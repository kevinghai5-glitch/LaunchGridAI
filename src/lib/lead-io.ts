// The Lead generator's IO — SERVER ONLY. lead-gen.ts decides; this file is the
// one place those decisions touch Prisma, Outscraper (outscraper.ts) and the
// free website fetch. The routes under src/app/api/leads call only this.
//
// The website scan is owner-name.ts's FREE path and nothing else: the native
// fetch (website-analyzer.ts) of the home page plus up to three linked
// contact/about/team pages, short timeouts, and the regex extractor. Never
// Firecrawl, never the AI tier — a bulk scan must cost nothing.

import { Prisma, type LeadPlace, type LeadRun } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { MIN_REVIEWS } from "@/lib/crm";
import { fetchWebsitePage } from "@/lib/website-analyzer";
import { extractOwnersRegex } from "@/lib/owner-name";
import {
  fetchTask,
  startEmailValidator,
  startLeadsAndContacts,
  startMapsSearch,
  startPhonesEnricher,
} from "@/lib/outscraper";
import {
  CALL_LOCALITIES,
  EASTERN_ZONES,
  buildRunFile,
  isLikelyPersonName,
  leadKey,
  parseRunState,
  parseSiteScan,
  parseStoredEmails,
  scanSiteWith,
  toPhoneType,
  type CachedPlace,
  type LeadChannel,
  type LeadIO,
  type PlacePatch,
  type RunState,
  type SiteScan,
  type StepResult,
} from "@/lib/lead-gen";
import { torontoDateKey } from "@/lib/lead-csv";

/** Per page of the free website scan, END TO END: fetchWebsitePage's own
 *  timeout stops at the headers, so scanSiteWith also caps the whole page,
 *  body included, at this. One scan ≤ 10s; a step's 12 (6 at a time) ≤ 20s. */
const SITE_TIMEOUT_MS = 5000;
/** How long one step holds a run: longer than the step route's maxDuration
 *  (60s), so a live step always outlasts its lease; a crashed one frees it. */
const LEASE_MS = 65_000;

const ms = (d: Date | null): number | null => (d ? d.getTime() : null);
const date = (n: number | null | undefined): Date | null => (typeof n === "number" ? new Date(n) : null);
const json = (v: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull =>
  v === null || v === undefined ? Prisma.DbNull : (v as Prisma.InputJsonValue);

function toCached(r: LeadPlace): CachedPlace {
  return {
    googlePlaceId: r.googlePlaceId,
    locality: r.locality,
    name: r.name,
    address: r.address,
    city: r.city,
    state: r.state,
    countryCode: r.countryCode,
    phone: r.phone,
    website: r.website,
    domain: r.domain,
    rating: r.rating,
    reviewCount: r.reviewCount,
    businessStatus: r.businessStatus,
    timeZone: r.timeZone,
    category: r.category,
    mapsUrl: r.mapsUrl,
    facebookUrl: r.facebookUrl,
    phoneType: r.phoneType ? toPhoneType(r.phoneType) : null,
    phoneTypeAt: ms(r.phoneTypeAt),
    contacts: r.contacts,
    contactsAt: ms(r.contactsAt),
    emails: parseStoredEmails(r.emails),
    // A website-found owner stored before isLikelyPersonName existed is
    // re-checked on the way in, so a junk name never reaches a file.
    ...(r.ownerSource === "website" && !isLikelyPersonName(r.ownerName)
      ? { ownerName: null, ownerTitle: null, linkedinUrl: null, ownerSource: null }
      : {
          ownerName: r.ownerName,
          ownerTitle: r.ownerTitle,
          linkedinUrl: r.linkedinUrl,
          ownerSource: r.ownerSource === "outscraper" || r.ownerSource === "website" ? r.ownerSource : null,
        }),
    siteScan: parseSiteScan(r.siteScan),
    siteScanAt: ms(r.siteScanAt),
  };
}

function patchData(p: PlacePatch): Prisma.LeadPlaceUpdateInput {
  const d: Prisma.LeadPlaceUpdateInput = {};
  if (p.facebookUrl !== undefined) d.facebookUrl = p.facebookUrl;
  if (p.phoneType !== undefined) d.phoneType = p.phoneType;
  if (p.phoneTypeAt !== undefined) d.phoneTypeAt = date(p.phoneTypeAt);
  if (p.contacts !== undefined) d.contacts = json(p.contacts);
  if (p.contactsAt !== undefined) d.contactsAt = date(p.contactsAt);
  if (p.emails !== undefined) {
    d.emails = json(p.emails);
    d.emailsAt = new Date();
  }
  if (p.ownerName !== undefined) d.ownerName = p.ownerName;
  if (p.ownerTitle !== undefined) d.ownerTitle = p.ownerTitle;
  if (p.linkedinUrl !== undefined) d.linkedinUrl = p.linkedinUrl;
  if (p.ownerSource !== undefined) d.ownerSource = p.ownerSource;
  if (p.siteScan !== undefined) d.siteScan = json(p.siteScan);
  if (p.siteScanAt !== undefined) d.siteScanAt = date(p.siteScanAt);
  return d;
}

/** The free website scan: home page + up to three contact/about/team pages,
 *  native fetch, regex owner extraction. */
export function scanSite(website: string, businessName: string): Promise<SiteScan> {
  return scanSiteWith(website, businessName, (url) => fetchWebsitePage(url, SITE_TIMEOUT_MS), extractOwnersRegex, SITE_TIMEOUT_MS);
}

/** scanSite, and the pages it read, for a caller that reads more off the same
 *  pages (Broker: the decision maker's title, the tools in use). The same
 *  fetch, the same pages, the same scan. Nothing is fetched twice. `allow`
 *  can refuse an address before it is fetched; `maxHtmlChars` keeps more of
 *  each page than the default. */
export async function scanSitePages(
  website: string,
  businessName: string,
  allow: (url: string) => boolean = () => true,
  maxHtmlChars?: number
): Promise<{ scan: SiteScan; pages: { url: string; html: string; text: string }[] }> {
  const read = new Map<string, { html: string; text: string }>();
  const scan = await scanSiteWith(
    website,
    businessName,
    async (url) => {
      const page = allow(url) ? await fetchWebsitePage(url, SITE_TIMEOUT_MS, maxHtmlChars) : { html: "", text: "" };
      read.set(url, page);
      return page;
    },
    extractOwnersRegex,
    SITE_TIMEOUT_MS
  );
  // scan.pages is the pages that loaded in time, home page first.
  return { scan, pages: scan.pages.flatMap((url) => (read.has(url) ? [{ url, ...(read.get(url) as { html: string; text: string }) }] : [])) };
}

/** Every address the email channel has already sent to. */
async function mailedAddresses(db: Pick<Prisma.TransactionClient, "leadExport">, userId: string): Promise<Set<string>> {
  const rows = await db.leadExport.findMany({ where: { userId, channel: "email", email: { not: null } }, select: { email: true } });
  return new Set(rows.flatMap((r) => r.email ?? []));
}

/** The LeadIO the step and estimate run on, scoped to one operator. */
export function prismaLeadIO(userId: string): LeadIO {
  return {
    now: () => Date.now(),
    startMaps: (queries, skip, region) => startMapsSearch(queries, skip, region),
    startPhones: (phones) => startPhonesEnricher(phones),
    startContacts: (domains) => startLeadsAndContacts(domains),
    startValidate: (emails) => startEmailValidator(emails),
    fetchTask: (url) => fetchTask(url),
    scanSite,

    async searches() {
      const rows = await prisma.leadSearch.findMany({
        where: { userId },
        select: { locality: true, skip: true, status: true, records: true, updatedAt: true },
      });
      return rows.map((r) => ({
        locality: r.locality,
        skip: r.skip,
        status: r.status === "done" || r.status === "pending" ? r.status : "failed",
        records: r.records,
        updatedAt: r.updatedAt.getTime(),
      }));
    },

    async markSearches(pages, status, taskId) {
      if (pages.length === 0) return;
      if (status === "failed") {
        // Only a page still pending is released — a stored page stays stored.
        await prisma.leadSearch.updateMany({
          where: { userId, status: "pending", OR: pages.map((p) => ({ locality: p.locality, skip: p.skip })) },
          data: { status: "failed" },
        });
        return;
      }
      await prisma.$transaction(
        pages.map((p) =>
          prisma.leadSearch.upsert({
            where: { userId_locality_skip: { userId, locality: p.locality, skip: p.skip } },
            create: { userId, locality: p.locality, skip: p.skip, status, taskId },
            update: { status, taskId, records: null },
          })
        )
      );
    },

    async savePlaces(rows, pages) {
      await prisma.$transaction([
        // Insert-only: a place already cached keeps its row and everything
        // paid for on it.
        prisma.leadPlace.createMany({ data: rows.map((r) => ({ userId, ...r })), skipDuplicates: true }),
        ...pages.map((p) =>
          prisma.leadSearch.upsert({
            where: { userId_locality_skip: { userId, locality: p.locality, skip: p.skip } },
            create: { userId, locality: p.locality, skip: p.skip, status: "done", records: p.records },
            update: { status: "done", records: p.records },
          })
        ),
      ]);
    },

    async cachedPlaces(channel, offset, limit) {
      // Pre-filters only (lead-gen.ts re-applies isCandidate): open, over the
      // review floor, and for calls Eastern zones in the calls localities.
      const rows = await prisma.leadPlace.findMany({
        where: {
          userId,
          businessStatus: "OPERATIONAL",
          reviewCount: { gte: MIN_REVIEWS },
          ...(channel === "calls" ? { timeZone: { in: Array.from(EASTERN_ZONES) }, locality: { in: [...CALL_LOCALITIES] } } : {}),
        },
        orderBy: [{ reviewCount: "desc" }, { rating: { sort: "desc", nulls: "last" } }, { googlePlaceId: "asc" }],
        skip: offset,
        take: limit,
      });
      return rows.map(toCached);
    },

    async ledger(channel) {
      const rows = await prisma.leadExport.findMany({ where: { userId, channel }, select: { googlePlaceId: true } });
      return new Set(rows.map((r) => r.googlePlaceId));
    },

    async exportedKeys(channel) {
      if (channel === "email") return mailedAddresses(prisma, userId);
      const rows = await prisma.leadExport.findMany({ where: { userId, channel }, select: { googlePlaceId: true } });
      if (rows.length === 0) return new Set();
      const places = await prisma.leadPlace.findMany({
        where: { userId, googlePlaceId: { in: rows.map((r) => r.googlePlaceId) } },
        select: { phone: true, ownerName: true, domain: true, name: true },
      });
      return new Set(places.flatMap((p) => leadKey(channel, p) ?? []));
    },

    async knownPlaceIds(ids) {
      if (ids.length === 0) return new Set();
      // EVERY Business row (cleared ones too) and every SDR pool row.
      const [biz, sdr] = await Promise.all([
        prisma.business.findMany({ where: { userId, googlePlaceId: { in: ids } }, select: { googlePlaceId: true } }),
        prisma.sdrProspect.findMany({ where: { userId, googlePlaceId: { in: ids } }, select: { googlePlaceId: true } }),
      ]);
      return new Set([...biz.map((b) => b.googlePlaceId as string), ...sdr.map((s) => s.googlePlaceId)]);
    },

    async placesByIds(ids) {
      if (ids.length === 0) return [];
      return (await prisma.leadPlace.findMany({ where: { userId, googlePlaceId: { in: ids } } })).map(toCached);
    },

    async updatePlaces(patches) {
      if (patches.length === 0) return;
      await prisma.$transaction(
        patches.map((p) =>
          prisma.leadPlace.update({
            where: { userId_googlePlaceId: { userId, googlePlaceId: p.googlePlaceId } },
            data: patchData(p),
          })
        )
      );
    },
  };
}

// ---------------------------------------------------------------------------
// Runs
// ---------------------------------------------------------------------------

/** Take the run's lease. Null when it is not this operator's, not running, or
 *  another step holds it — the caller then just reports the run as it is. */
export async function acquireRun(userId: string, runId: string): Promise<(LeadRun & { parsed: RunState }) | null> {
  const now = new Date();
  const got = await prisma.leadRun.updateMany({
    where: { id: runId, userId, status: "running", OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
    data: { lockedUntil: new Date(now.getTime() + LEASE_MS) },
  });
  if (got.count !== 1) return null;
  const run = await prisma.leadRun.findFirst({ where: { id: runId, userId } });
  if (!run) return null;
  const parsed = parseRunState(run.state);
  if (!parsed) {
    await prisma.leadRun.update({
      where: { id: run.id },
      data: { status: "failed", lockedUntil: null, finishedAt: now },
    });
    return null;
  }
  return { ...run, parsed };
}

/**
 * Write one step's outcome and release the lease. A finished run writes the
 * ledger, the run's file and its done status in ONE transaction: the ledger's
 * unique (userId, channel, googlePlaceId) refuses a place another run exported
 * a moment ago, nothing is written, and the run stays running to re-pick
 * ("conflict"). The same holds for the email batch number, and for an email
 * address already sent (unique (userId, channel, email)).
 */
export async function commitStep(
  userId: string,
  run: Pick<LeadRun, "id" | "channel">,
  result: StepResult
): Promise<"ok" | "conflict"> {
  const channel = run.channel as LeadChannel;
  if (result.status === "done" && result.finish) {
    const places = result.finish;
    try {
      await prisma.$transaction(async (tx) => {
        let batchNo: number | null = null;
        if (channel === "email" && places.length > 0) {
          const agg = await tx.leadRun.aggregate({ where: { userId, channel: "email" }, _max: { batchNo: true } });
          batchNo = (agg._max.batchNo ?? 0) + 1;
        }
        // The addresses already sent, so the file picks exactly what the walk did.
        const mailed = channel === "email" ? await mailedAddresses(tx, userId) : undefined;
        const file = buildRunFile(channel, places, torontoDateKey(new Date()), batchNo, mailed);
        const rows = file.rowCount;
        if (file.ledger.length > 0) {
          await tx.leadExport.createMany({
            data: file.ledger.map(({ googlePlaceId, email }) => ({ userId, channel, googlePlaceId, email, runId: run.id })),
          });
        }
        const res = await tx.leadRun.updateMany({
          where: { id: run.id, userId, status: "running" },
          data: {
            status: "done",
            state: { ...result.state, done: rows } as Prisma.InputJsonValue,
            fileName: rows > 0 ? file.fileName : null,
            csv: rows > 0 ? file.csv : null,
            rowCount: rows,
            batchNo: rows > 0 ? batchNo : null,
            finishedAt: new Date(),
            lockedUntil: null,
          },
        });
        if (res.count !== 1) throw new Error("This run is no longer running");
      });
      return "ok";
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        await prisma.leadRun.updateMany({
          where: { id: run.id, userId, status: "running" },
          data: {
            state: { ...result.state, stop: null, label: "Another run just exported some of these — re-picking…" } as Prisma.InputJsonValue,
            lockedUntil: null,
          },
        });
        return "conflict";
      }
      throw e;
    }
  }
  await prisma.leadRun.updateMany({
    where: { id: run.id, userId, status: "running" },
    data: {
      status: result.status,
      state: result.state as Prisma.InputJsonValue,
      finishedAt: result.status === "running" ? null : new Date(),
      lockedUntil: null,
    },
  });
  return "ok";
}

/** Release a lease without changing anything (a step that threw). */
export async function releaseRun(userId: string, runId: string): Promise<void> {
  await prisma.leadRun.updateMany({ where: { id: runId, userId }, data: { lockedUntil: null } });
}
