/** The SDR supply pool — see src/lib/sdr-batches.ts and the SdrProspect model.
 *
 *  GET → per niche: how many unclaimed businesses sit in each region, how many
 *        have been handed out, and how many of the rotation's places have been
 *        pulled. "Available" counts only unclaimed rows at or above the review
 *        floor (crm.ts MIN_REVIEWS): the rows a batch can actually pick.
 *        This is what the roster panel prints beside each line, so the operator
 *        sees the runway BEFORE he clicks generate.
 *
 *  POST { niche } → pull ONE WAVE of not-yet-pulled metros for that niche from
 *        Google Places and add every dialable, never-seen business to the pool.
 *        Returns how many metros remain; the panel keeps calling until zero.
 *
 *  Waves, not the whole rotation, because a full niche is thousands of Places
 *  requests at the rate the API tolerates (~5/s) — the better part of an hour,
 *  far past what one browser request should be trusted to hold open. Each wave is idempotent: a metro
 *  counts as pulled once it has a pool row, so a wave cut off halfway just
 *  leaves fewer metros for the next call.
 *
 *  Cost, said plainly because it is real money on his key: every page is a
 *  billed Text Search request at the Enterprise rate ($35 per 1,000 — the lean
 *  field mask keeps it off the Atmosphere tier), a place is 1-5 pages, and a
 *  niche with a second phrasing pulls twice. The panel quotes the number from
 *  the sweep; the order of magnitude is hundreds of dollars for the whole
 *  rotation, once.
 */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { searchBusinesses, type PlaceResult } from "@/lib/google-places";
import { queriesForNiche } from "@/lib/niche-variants";
import { normalizePhone } from "@/lib/call-queue-csv";
import { metrosInRegions, regionOfMetro, REGIONS, type Region } from "@/lib/call-timing";
import { SDR_NICHES, pullCostUsd, type SdrNiche } from "@/lib/sdr-batches";
import { MIN_REVIEWS } from "@/lib/crm";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Metros per POST. ~24 × 4.5 pages ≈ 110 requests ≈ 30s at the API's pace;
 *  double for a niche with a variant phrasing. */
const WAVE = 24;

/** Google throttles hard above ~10 requests/s and runTextSearch's retry only
 *  covers a burst. Two metros in flight, pages sequential within each, sits at
 *  ~5/s and drew zero 429s across a 2,900-request census. */
const IN_FLIGHT = 2;

const ALL_METROS = metrosInRegions([...REGIONS]);

function isSdrNiche(v: unknown): v is SdrNiche {
  return typeof v === "string" && (SDR_NICHES as readonly string[]).includes(v);
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [rows, callable] = await Promise.all([
    prisma.sdrProspect.groupBy({
      by: ["niche", "metro", "assignedTo"],
      where: { userId: session.user.id },
      _count: { _all: true },
    }),
    // Only rows a batch can actually pick: unclaimed and at or above the review
    // floor (the same rule as isCallableProspect; a null count is excluded).
    prisma.sdrProspect.groupBy({
      by: ["niche", "metro"],
      where: { userId: session.user.id, assignedTo: null, reviewCount: { gte: MIN_REVIEWS } },
      _count: { _all: true },
    }),
  ]);

  const empty = () => ({
    available: 0,
    claimed: 0,
    byRegion: Object.fromEntries(REGIONS.map((r) => [r, 0])) as Record<Region, number>,
    metrosPulled: 0,
    metrosTotal: ALL_METROS.length,
    /** What pulling the rest of the rotation would bill, in USD. */
    remainingCostUsd: 0,
  });
  const out: Record<string, ReturnType<typeof empty>> = Object.fromEntries(
    SDR_NICHES.map((n) => [n, empty()])
  );
  const pulled = new Map<string, Set<string>>();
  for (const r of rows) {
    const bucket = out[r.niche];
    if (!bucket) continue; // a niche no longer on the list — its rows stay, invisible here
    if (r.assignedTo) bucket.claimed += r._count._all;
    // Under-floor rows still mark a metro as pulled: they were fetched.
    if (!pulled.has(r.niche)) pulled.set(r.niche, new Set());
    pulled.get(r.niche)!.add(r.metro);
  }
  for (const r of callable) {
    const bucket = out[r.niche];
    if (!bucket) continue;
    const n = r._count._all;
    bucket.available += n;
    const region = regionOfMetro(r.metro);
    if (region) bucket.byRegion[region] += n;
  }
  for (const n of SDR_NICHES) {
    out[n].metrosPulled = pulled.get(n)?.size ?? 0;
    out[n].remainingCostUsd = Math.round(pullCostUsd(n, ALL_METROS.length - out[n].metrosPulled));
  }

  return NextResponse.json({ pool: out });
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { niche?: unknown } | null;
  const niche = body?.niche;
  if (!isSdrNiche(niche)) {
    return NextResponse.json({ error: `niche must be one of: ${SDR_NICHES.join(", ")}` }, { status: 400 });
  }
  if (!process.env.GOOGLE_PLACES_API_KEY) {
    return NextResponse.json({ error: "GOOGLE_PLACES_API_KEY not configured" }, { status: 503 });
  }

  // A metro is pulled once it has a row. (A metro that truly returns nothing
  // dialable is re-pulled on the next fill — rare, and cheap.)
  const [pulledRows, known] = await Promise.all([
    prisma.sdrProspect.groupBy({ by: ["metro"], where: { userId: session.user.id, niche } }),
    // EVERY Business row, live or cleared, any status. A place Kevin already
    // has — in his queue, dialed last month, booked, do-not-call — is never
    // pooled, so it can never be handed to a setter. The pool's own duplicates
    // are stopped by its unique index (skipDuplicates below).
    prisma.business.findMany({
      where: { userId: session.user.id, googlePlaceId: { not: null } },
      select: { googlePlaceId: true },
    }),
  ]);
  const pulled = new Set(pulledRows.map((r) => r.metro));
  const exclude = new Set(known.map((b) => b.googlePlaceId!));
  const remainingMetros = ALL_METROS.filter((m) => !pulled.has(m));
  const wave = remainingMetros.slice(0, WAVE);

  // Sequential within a metro (each phrasing pages on its own), IN_FLIGHT
  // metros at a time. One metro failing — a 429 that outlasted the retry, a
  // transient 5xx — yields [] and is simply not marked pulled, so the next wave
  // picks it up again.
  const collected: { place: PlaceResult; metro: string }[] = [];
  const seen = new Set<string>();
  let cursor = 0;
  await Promise.all(
    Array.from({ length: IN_FLIGHT }, async () => {
      while (cursor < wave.length) {
        const metro = wave[cursor++];
        for (const q of queriesForNiche(niche)) {
          // lean: the pool never shows a blurb or a photo, and leaving the one
          // Atmosphere-tier field out of the mask bills every page at the
          // Enterprise rate instead — see google-places.ts.
          const places = await searchBusinesses(q, metro, 60, { resolvePhotos: false, lean: true }).catch(
            () => [] as PlaceResult[]
          );
          for (const p of places) {
            if (!p.placeId || seen.has(p.placeId) || exclude.has(p.placeId)) continue;
            // Dialable or nothing. The pool exists to be exported, and the CSV
            // builder skips a row it cannot normalize — so the pool holds only
            // what the file would take.
            if (!normalizePhone(p.phone)) continue;
            seen.add(p.placeId);
            collected.push({ place: p, metro });
          }
        }
      }
    })
  );

  let added = 0;
  if (collected.length > 0) {
    const res = await prisma.sdrProspect.createMany({
      skipDuplicates: true,
      data: collected.map(({ place: p, metro }) => ({
        userId: session.user.id,
        niche,
        metro,
        googlePlaceId: p.placeId,
        name: p.name,
        address: p.address || null,
        phone: p.phone,
        website: p.website || null,
        rating: p.rating || null,
        reviewCount: p.userRatingsTotal || null,
        mapsUrl: p.mapsUrl || null,
        category: p.category || null,
      })),
    });
    added = res.count;
  }

  return NextResponse.json({
    niche,
    pulled: wave.length,
    added,
    remaining: remainingMetros.length - wave.length,
    metrosTotal: ALL_METROS.length,
  });
}
