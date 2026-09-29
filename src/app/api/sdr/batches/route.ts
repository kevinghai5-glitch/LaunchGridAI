/** Generate the setters' weekly CSVs — one file per roster line, in one ZIP.
 *
 *  POST → sdr-batches-YYYY-MM-DD.zip
 *    For each roster line, in roster order:
 *      1. pick — the line's share of its niche's UNCLAIMED pool, in its regions,
 *         east → west, biggest market first, most reviews first, under the
 *         review floor never (pickForAssignment)
 *      2. drop any place that has since grown a Business row of ANY kind (a
 *         business Kevin hand-added as booked while it sat in the pool must not
 *         reach a setter; cleared rows count too — that is a business already
 *         dialed once)
 *      3. write call angles — the same writeAngles + output gate the daily
 *         batch uses, so an SDR row can never carry a claim the daily one
 *         could not
 *      4. ONE transaction: claim the pool rows (assignedTo IS NULL in the
 *         WHERE, so a racing batch cannot take the same row), create the
 *         Business rows stamped assignedTo, flip them to dialed through the
 *         existing dial-status writer, and clear them — the same end state the
 *         daily export leaves, because to this software an exported business
 *         IS a dialed business
 *      5. the existing CSV builder, the existing thirteen columns
 *    Nothing is claimed unless its file is built; a failure mid-line rolls the
 *    line's claims back and the earlier lines' files still come down.
 *
 *  GET               → the batches already generated, newest first
 *  GET ?at=<ISO>     → the ZIP for that batch again, rebuilt from the Business
 *                      rows it created (angles were persisted with them). A
 *                      download that failed halfway is not a lost week.
 */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import JSZip from "jszip";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { buildCallQueueCsv, type ExportLead } from "@/lib/call-queue-csv";
import { dateKeyOf } from "@/lib/call-queue-query";
import { recordDialStatusBulk } from "@/lib/dial-status";
import { metrosInRegions } from "@/lib/call-timing";
import { selectFinding, type Benchmark, type FindingSignals } from "@/lib/prospect-finding";
import { writeAngles, type ScoredProspect } from "@/lib/daily-prospects";
import { isCallableProspect } from "@/lib/crm";
import {
  DEFAULT_SDR_ASSIGNMENTS,
  batchZipName,
  parseAssignments,
  pickForAssignment,
  sdrFilename,
  type SdrAssignment,
} from "@/lib/sdr-batches";

export const dynamic = "force-dynamic";
// Five lines × up to ~95 parallel angle-writing calls each. The daily route
// budgets 300 for a 150-lead run; this is the same work five times, sequential.
export const maxDuration = 300;

interface BatchFile {
  sdr: string;
  niche: string;
  file: string;
  rows: number;
  /** Callable unclaimed rows (at or above the review floor) in the line's
   *  niche+regions BEFORE this pick — the runway. */
  available: number;
}

function zipResponse(buffer: Buffer, name: string, files: BatchFile[]): NextResponse {
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${name}"`,
      // Headers are Latin-1. A setter called José would throw "Invalid
      // character in header content" out of Node and lose the whole ZIP, so
      // everything outside printable ASCII goes as a JSON \u escape — still
      // valid JSON on the other side, and JSON.parse restores the accent.
      "X-Batches": JSON.stringify(files).replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`),
      "Cache-Control": "no-store",
    },
  });
}

/** A Business row → the exporter's lead shape. Same mapping the daily export
 *  makes, minus the fields that never reach a column. */
type CreatedRow = {
  id: string;
  name: string;
  phone: string | null;
  website: string | null;
  city: string | null;
  address: string | null;
  industry: string | null;
  status: string;
  dialStatus: string;
  rating: number | null;
  reviewCount: number | null;
  mapsUrl: string | null;
  outreachAngle: string | null;
  ownerName: string | null;
};
function toExportLead(b: CreatedRow): ExportLead {
  return {
    id: b.id,
    name: b.name,
    phone: b.phone,
    website: b.website,
    city: b.city,
    address: b.address,
    industry: b.industry,
    status: b.status,
    dialStatus: "dialed",
    nextAction: null,
    attemptCount: 0,
    rating: b.rating,
    reviewCount: b.reviewCount,
    mapsUrl: b.mapsUrl,
    painPoint: null,
    outreachAngle: b.outreachAngle,
    ownerName: b.ownerName,
  };
}

async function generateLine(
  userId: string,
  line: SdrAssignment,
  at: Date,
  dateKey: string
): Promise<{ file: BatchFile; csv: string } | null> {
  const metros = metrosInRegions(line.regions);
  // The WHOLE niche pool for these regions, claimed rows included: the
  // unclaimed part is what we pick from, and every row is a competitor a review
  // gap can be direction-checked against (same city, same category, free).
  const pool = await prisma.sdrProspect.findMany({
    where: { userId, niche: line.niche, metro: { in: metros } },
    select: {
      id: true, metro: true, googlePlaceId: true, name: true, address: true, phone: true,
      website: true, rating: true, reviewCount: true, mapsUrl: true, category: true, assignedTo: true,
    },
  });
  const unclaimed = pool.filter((r) => r.assignedTo === null);
  // The runway counts only rows the pick can take (at or above the review
  // floor); the pick and the benchmarks still see every row.
  const available = unclaimed.filter((r) => isCallableProspect(r.reviewCount)).length;
  const picked0 = pickForAssignment(unclaimed, line);
  if (picked0.length === 0) {
    return { file: { sdr: line.sdr, niche: line.niche, file: sdrFilename(line.sdr, line.niche, dateKey), rows: 0, available }, csv: "" };
  }

  // Any Business row for these places — live or cleared — means Kevin already
  // has this business, and a setter must not.
  const taken = new Set(
    (
      await prisma.business.findMany({
        where: { userId, googlePlaceId: { in: picked0.map((r) => r.googlePlaceId) } },
        select: { googlePlaceId: true },
      })
    ).map((b) => b.googlePlaceId)
  );
  const picked = picked0.filter((r) => !taken.has(r.googlePlaceId));

  // Benchmarks per metro, from the pool itself.
  const benchmarks = new Map<string, Benchmark[]>();
  for (const r of pool) {
    if (!r.reviewCount) continue;
    const arr = benchmarks.get(r.metro) ?? [];
    arr.push({ name: r.name, reviews: r.reviewCount });
    benchmarks.set(r.metro, arr);
  }
  const prospects: ScoredProspect[] = picked.map((r) => {
    const signals: FindingSignals = {
      name: r.name,
      hasWebsite: Boolean(r.website),
      rating: r.rating ?? 0,
      reviews: r.reviewCount ?? 0,
    };
    return {
      placeId: r.googlePlaceId,
      name: r.name,
      address: r.address ?? "",
      phone: r.phone,
      website: r.website ?? "",
      rating: r.rating ?? 0,
      userRatingsTotal: r.reviewCount ?? 0,
      mapsUrl: r.mapsUrl ?? "",
      category: r.category ?? "",
      description: "",
      photoUrl: "",
      photoName: "",
      location: { lat: 0, lng: 0 },
      metro: r.metro,
      finding: selectFinding(signals, benchmarks.get(r.metro) ?? []),
    };
  });
  // Outside the transaction: an LLM call has no place inside a held DB lock,
  // and the gate guarantees an angle for every row whether the model answers
  // or not.
  const angles = await writeAngles(prospects, line.niche);

  const created = await prisma.$transaction(async (tx) => {
    // THE CLAIM. `assignedTo: null` in the WHERE is the whole guarantee: a row
    // another batch took a millisecond ago does not match, is not claimed, and
    // is not in this file.
    await tx.sdrProspect.updateMany({
      where: { id: { in: picked.map((r) => r.id) }, userId, assignedTo: null },
      data: { assignedTo: line.sdr, assignedAt: at },
    });
    const won = await tx.sdrProspect.findMany({
      where: { id: { in: picked.map((r) => r.id) }, assignedTo: line.sdr, assignedAt: at },
      select: { id: true },
    });
    const wonIds = new Set(won.map((w) => w.id));

    const rows = await tx.business.createManyAndReturn({
      skipDuplicates: true,
      data: picked
        .map((r, i) => ({ r, angle: angles[i] }))
        .filter(({ r }) => wonIds.has(r.id))
        .map(({ r, angle }) => ({
          userId,
          googlePlaceId: r.googlePlaceId,
          name: r.name,
          address: r.address,
          phone: r.phone,
          website: r.website,
          rating: r.rating,
          reviewCount: r.reviewCount,
          mapsUrl: r.mapsUrl,
          category: r.category,
          industry: line.niche,
          // The FULL metro — "Chicago, IL". A setter dialling across four time
          // zones needs the state on the row; Kevin's own leads carry the
          // short name because he knows his cities.
          city: r.metro,
          painPoint: angle?.painPoint || null,
          outreachAngle: angle?.outreachAngle || null,
          status: "QUEUED",
          source: "SDR",
          assignedTo: line.sdr,
          assignedAt: at,
          lastActivityAt: at,
        })),
      select: {
        id: true, name: true, phone: true, website: true, city: true, address: true, industry: true,
        status: true, dialStatus: true, rating: true, reviewCount: true, mapsUrl: true, outreachAngle: true, ownerName: true,
      },
    });
    const ids = rows.map((b) => b.id);
    // Exported = dialed, through the one writer every dial-status change uses,
    // so the append-only trail reads the same for a setter's file as for his.
    await recordDialStatusBulk(tx, { businessIds: ids, userId, status: "dialed", source: "export", at });
    // And cleared, exactly as the daily export clears: the row, its history and
    // its place id all survive; it just never shows in a list again.
    await tx.business.updateMany({ where: { id: { in: ids }, userId }, data: { deletedAt: at } });
    return rows;
  });

  // The pick already ran normalizePhone, so nothing is skipped here; the
  // builder's own guard stays in the path regardless.
  const { csv, rowCount } = buildCallQueueCsv(created.map(toExportLead), dateKey);
  return {
    file: { sdr: line.sdr, niche: line.niche, file: sdrFilename(line.sdr, line.niche, dateKey), rows: rowCount, available },
    csv,
  };
}

export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { sdrAssignments: true } });
  const roster = parseAssignments(user?.sdrAssignments) ?? DEFAULT_SDR_ASSIGNMENTS;

  const at = new Date();
  const dateKey = dateKeyOf(at);
  const zip = new JSZip();
  const files: BatchFile[] = [];
  for (const line of roster) {
    const out = await generateLine(userId, line, at, dateKey);
    if (!out) continue;
    files.push(out.file);
    if (out.file.rows > 0) zip.file(out.file.file, out.csv);
  }

  if (files.every((f) => f.rows === 0)) {
    return NextResponse.json(
      { error: "The pool is empty for every roster line. Fill the pool for each niche first.", files },
      { status: 409 }
    );
  }
  const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return zipResponse(buffer, batchZipName(dateKey), files);
}

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const atParam = new URL(req.url).searchParams.get("at");

  if (!atParam) {
    const groups = await prisma.business.groupBy({
      by: ["assignedAt", "assignedTo", "industry"],
      where: { userId, assignedTo: { not: null }, assignedAt: { not: null } },
      _count: { _all: true },
      orderBy: { assignedAt: "desc" },
    });
    const batches = new Map<string, { at: string; files: { sdr: string; niche: string; rows: number }[] }>();
    for (const g of groups) {
      const key = g.assignedAt!.toISOString();
      if (!batches.has(key)) batches.set(key, { at: key, files: [] });
      batches.get(key)!.files.push({ sdr: g.assignedTo!, niche: g.industry ?? "", rows: g._count._all });
    }
    return NextResponse.json({ batches: Array.from(batches.values()).slice(0, 12) });
  }

  const at = new Date(atParam);
  if (Number.isNaN(at.getTime())) return NextResponse.json({ error: "bad at" }, { status: 400 });
  const rows = await prisma.business.findMany({
    where: { userId, assignedAt: at, assignedTo: { not: null } },
    select: {
      id: true, name: true, phone: true, website: true, city: true, address: true, industry: true,
      status: true, dialStatus: true, rating: true, reviewCount: true, mapsUrl: true, outreachAngle: true, ownerName: true,
      assignedTo: true,
    },
    orderBy: { createdAt: "asc" },
  });
  if (rows.length === 0) return NextResponse.json({ error: "No batch at that time" }, { status: 404 });

  const dateKey = dateKeyOf(at);
  const byFile = new Map<string, { sdr: string; niche: string; rows: CreatedRow[] }>();
  for (const b of rows) {
    const key = `${b.assignedTo} ${b.industry}`;
    if (!byFile.has(key)) byFile.set(key, { sdr: b.assignedTo!, niche: b.industry ?? "", rows: [] });
    byFile.get(key)!.rows.push(b);
  }
  const zip = new JSZip();
  const files: BatchFile[] = [];
  for (const f of Array.from(byFile.values())) {
    const { csv, rowCount } = buildCallQueueCsv(f.rows.map(toExportLead), dateKey);
    const name = sdrFilename(f.sdr, f.niche, dateKey);
    zip.file(name, csv);
    files.push({ sdr: f.sdr, niche: f.niche, file: name, rows: rowCount, available: 0 });
  }
  const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return zipResponse(buffer, batchZipName(dateKey), files);
}
