// LinkedIn leads, the part that touches the world — SERVER ONLY.
// linkedin-leads.ts decides what to search and who counts; this file runs the
// search (Firecrawl, on its free monthly credits) and keeps the results.
//
// No repeats, three ways: a profile is one row for good (unique handle), a row
// is handed to one run for good (runId is only ever set while it is null), and
// a search already done is never done again.

import type { LinkedinRun } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { creditsRefillOn, searchWeb, type FirecrawlSearchResult } from "@/lib/firecrawl";
import {
  MAX_SEARCHES_PER_RUN,
  RESULTS_PER_SEARCH,
  nextSearch,
  nicheOf,
  peopleFromResults,
  profileHandle,
  searchQuery,
} from "@/lib/linkedin-leads";

/** Longer than the step route's 60s, so a live step always outlasts its lease. */
const LEASE_MS = 65_000;

export interface LinkedinRunView {
  id: string;
  niche: string;
  target: number;
  found: number;
  running: boolean;
  /** Why it stopped short, when it did. */
  note: string | null;
}

export const linkedinReady = (): boolean => Boolean(process.env.FIRECRAWL_API_KEY);

async function view(run: LinkedinRun): Promise<LinkedinRunView> {
  const found = await prisma.linkedinLead.count({ where: { runId: run.id } });
  return { id: run.id, niche: run.niche, target: run.target, found, running: run.status === "running", note: run.note };
}

export async function latestLinkedinRun(userId: string): Promise<LinkedinRunView | null> {
  const run = await prisma.linkedinRun.findFirst({ where: { userId, deletedAt: null }, orderBy: { createdAt: "desc" } });
  return run && view(run);
}

/** Start a run, or hand back the one still going. */
export async function startLinkedinRun(userId: string, niche: string, target: number): Promise<LinkedinRunView> {
  const going = await prisma.linkedinRun.findFirst({ where: { userId, status: "running", deletedAt: null } });
  return view(going ?? (await prisma.linkedinRun.create({ data: { userId, niche, target } })));
}

/** Give the run up to `need` people nobody has been given yet, the best
 *  connected first. */
async function handOver(userId: string, run: LinkedinRun, need: number): Promise<number> {
  if (need <= 0) return 0;
  const spare = await prisma.linkedinLead.findMany({
    where: { userId, niche: run.niche, runId: null, deletedAt: null },
    orderBy: [{ connections: { sort: "desc", nulls: "last" } }, { createdAt: "asc" }, { id: "asc" }],
    take: need,
    select: { id: true },
  });
  const { count } = await prisma.linkedinLead.updateMany({
    where: { id: { in: spare.map((s) => s.id) }, userId, runId: null },
    data: { runId: run.id },
  });
  return count;
}

/** Profiles the older Outscraper list already gave out. */
async function handedOutBefore(userId: string): Promise<Set<string>> {
  const rows = await prisma.leadExport.findMany({ where: { userId, channel: "linkedin" }, select: { googlePlaceId: true } });
  const places = await prisma.leadPlace.findMany({
    where: { userId, googlePlaceId: { in: rows.map((r) => r.googlePlaceId) }, linkedinUrl: { not: null } },
    select: { linkedinUrl: true },
  });
  return new Set(places.flatMap((p) => profileHandle(p.linkedinUrl ?? "") ?? []));
}

/** Save the decision makers in these results who use LinkedIn, for any run to
 *  hand over. Someone already saved is left exactly as they are. */
export async function keepPeople(userId: string, nicheLabel: string, results: readonly FirecrawlSearchResult[]): Promise<number> {
  const niche = nicheOf(nicheLabel);
  if (!niche) return 0;
  const before = await handedOutBefore(userId);
  const people = peopleFromResults(results, niche).filter((p) => !before.has(p.handle));
  await prisma.linkedinLead.createMany({ data: people.map((p) => ({ ...p, userId, niche: nicheLabel })), skipDuplicates: true });
  return people.length;
}

export interface StepOutcome {
  run: LinkedinRunView;
  /** Wait this long before the next step: the search asked us to slow down. */
  waitMs?: number;
  /** The search didn't answer. Nothing was used up; try again. */
  failed?: boolean;
}

/** One bounded step: hand over who we already have, then at most ONE search.
 *  The page calls it until the run is done. */
export async function stepLinkedinRun(userId: string, id: string): Promise<StepOutcome | null> {
  const now = new Date();
  const lease = await prisma.linkedinRun.updateMany({
    where: { id, userId, status: "running", OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
    data: { lockedUntil: new Date(now.getTime() + LEASE_MS) },
  });
  const run = await prisma.linkedinRun.findFirst({ where: { id, userId } });
  if (!run) return null;
  if (lease.count === 0) return { run: await view(run), waitMs: 3000 };

  const finish = async (data: { status?: "done"; note?: string; searches?: { increment: number } } = {}): Promise<LinkedinRunView> =>
    view(await prisma.linkedinRun.update({ where: { id: run.id }, data: { ...data, lockedUntil: null } }));

  try {
    let need = run.target - (await prisma.linkedinLead.count({ where: { runId: run.id } }));
    need -= await handOver(userId, run, need);
    if (need <= 0) return { run: await finish({ status: "done" }) };

    const niche = nicheOf(run.niche);
    const done = await prisma.linkedinSearch.findMany({
      where: { userId, niche: run.niche },
      select: { locality: true, variant: true, found: true },
    });
    const search = nextSearch(done);
    if (!niche || !search) return { run: await finish({ status: "done", note: "That's everyone we could find in this industry." }) };
    if (run.searches >= MAX_SEARCHES_PER_RUN) {
      return { run: await finish({ status: "done", note: "Active owners are harder to find in this industry. Press Generate to keep looking." }) };
    }

    const result = await searchWeb(searchQuery(niche, search), RESULTS_PER_SEARCH, 40_000);
    if (!result.ok) {
      if (result.reason === "rate") return { run: await finish(), waitMs: Math.min(result.retryAfterMs ?? 15_000, 60_000) };
      if (result.reason === "credits") {
        const day = (await creditsRefillOn())?.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "America/Toronto" });
        return { run: await finish({ status: "done", note: `This month's free searches are used up. They come back ${day ? `on ${day}` : "next month"}.` }) };
      }
      return { run: await finish(), failed: true };
    }

    const found = await keepPeople(userId, run.niche, result.results);
    const key = { userId, niche: run.niche, locality: search.locality, variant: search.variant };
    await prisma.linkedinSearch.upsert({
      where: { userId_niche_locality_variant: key },
      create: { ...key, found },
      update: {},
    });
    need -= await handOver(userId, run, need);
    return { run: await finish({ ...(need <= 0 ? { status: "done" as const } : {}), searches: { increment: 1 } }) };
  } catch (e) {
    await prisma.linkedinRun.updateMany({ where: { id: run.id }, data: { lockedUntil: null } });
    throw e;
  }
}
