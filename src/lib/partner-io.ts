// Instagram partners, the part that touches the world — SERVER ONLY.
// partner-leads.ts decides what to search and who is kept; this file runs the
// search (Google, through the shared search in serper.ts) and keeps the
// results. instagram.com itself is never fetched.
//
// No repeats, three ways: a handle is one row for good (unique per user,
// across every run and type), a row is handed to one run for good (runId is
// only ever set while it is null), and a search already done is never done
// again.

import type { PartnerRun } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { dayOf } from "@/lib/pipeline";
import { searchReady, searchWeb } from "@/lib/serper";
import {
  DEFAULT_TEMPLATES,
  MAX_SEARCHES_PER_RUN,
  RESULTS_PER_SEARCH,
  accountsFromResults,
  nextSearch,
  typeOf,
  type Templates,
} from "@/lib/partner-leads";

/** Longer than the step route's 60s, so a live step always outlasts its lease. */
const LEASE_MS = 65_000;

export interface PartnerRunView {
  id: string;
  type: string;
  target: number;
  found: number;
  running: boolean;
  /** Why it stopped short, when it did. */
  note: string | null;
  /** Searches this run has used, and all partner searches this month. */
  searches: number;
  monthSearches: number;
}

export const partnersReady = (): boolean => searchReady();

/** Partner searches done this calendar month, Toronto time. */
async function searchesThisMonth(userId: string, now = new Date()): Promise<number> {
  const recent = await prisma.partnerSearch.findMany({
    where: { userId, createdAt: { gte: new Date(now.getTime() - 32 * 86_400_000) } },
    select: { createdAt: true },
  });
  const month = dayOf(now).slice(0, 7);
  return recent.filter((s) => dayOf(s.createdAt).slice(0, 7) === month).length;
}

async function view(run: PartnerRun): Promise<PartnerRunView> {
  const [found, monthSearches] = await Promise.all([prisma.partnerLead.count({ where: { runId: run.id } }), searchesThisMonth(run.userId)]);
  return { id: run.id, type: run.type, target: run.target, found, running: run.status === "running", note: run.note, searches: run.searches, monthSearches };
}

export async function latestPartnerRun(userId: string): Promise<PartnerRunView | null> {
  const run = await prisma.partnerRun.findFirst({ where: { userId, deletedAt: null }, orderBy: { createdAt: "desc" } });
  return run && view(run);
}

/** Start a run, or hand back the one still going. */
export async function startPartnerRun(userId: string, type: string, target: number): Promise<PartnerRunView> {
  const going = await prisma.partnerRun.findFirst({ where: { userId, status: "running", deletedAt: null } });
  return view(going ?? (await prisma.partnerRun.create({ data: { userId, type, target } })));
}

/** Give the run up to `need` accounts nobody has been given yet, the biggest
 *  following first. */
async function handOver(userId: string, run: PartnerRun, need: number): Promise<number> {
  if (need <= 0) return 0;
  const spare = await prisma.partnerLead.findMany({
    where: { userId, type: run.type, runId: null, deletedAt: null },
    orderBy: [{ followers: { sort: "desc", nulls: "last" } }, { createdAt: "asc" }, { id: "asc" }],
    take: need,
    select: { id: true },
  });
  const { count } = await prisma.partnerLead.updateMany({
    where: { id: { in: spare.map((s) => s.id) }, userId, runId: null },
    data: { runId: run.id },
  });
  return count;
}

export interface StepOutcome {
  run: PartnerRunView;
  /** Wait this long before the next step: the search asked us to slow down. */
  waitMs?: number;
  /** The search didn't answer. Nothing was used up; try again. */
  failed?: boolean;
}

/** One bounded step: hand over who we already have, then at most ONE search.
 *  The page calls it until the run is done. */
export async function stepPartnerRun(userId: string, id: string): Promise<StepOutcome | null> {
  const now = new Date();
  const lease = await prisma.partnerRun.updateMany({
    where: { id, userId, status: "running", OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
    data: { lockedUntil: new Date(now.getTime() + LEASE_MS) },
  });
  const run = await prisma.partnerRun.findFirst({ where: { id, userId } });
  if (!run) return null;
  if (lease.count === 0) return { run: await view(run), waitMs: 3000 };

  const finish = async (data: { status?: "done"; note?: string; searches?: { increment: number } } = {}): Promise<PartnerRunView> =>
    view(await prisma.partnerRun.update({ where: { id: run.id }, data: { ...data, lockedUntil: null } }));

  try {
    let need = run.target - (await prisma.partnerLead.count({ where: { runId: run.id } }));
    need -= await handOver(userId, run, need);
    if (need <= 0) return { run: await finish({ status: "done" }) };

    const type = typeOf(run.type);
    const done = await prisma.partnerSearch.findMany({ where: { userId, type: run.type }, select: { query: true, page: true, results: true } });
    const search = type && nextSearch(type, done);
    if (!type || !search) return { run: await finish({ status: "done", note: "That's everyone we could find for this type." }) };
    if (run.searches >= MAX_SEARCHES_PER_RUN) {
      return { run: await finish({ status: "done", note: `Stopped at ${MAX_SEARCHES_PER_RUN} searches. Press Find to keep looking.` }) };
    }

    const result = await searchWeb(search.query, RESULTS_PER_SEARCH, search.page);
    if (!result.ok) {
      if (result.reason === "rate") return { run: await finish(), waitMs: Math.min(result.retryAfterMs ?? 15_000, 60_000) };
      if (result.reason === "credits") return { run: await finish({ status: "done", note: "Search credits used up" }) };
      return { run: await finish(), failed: true };
    }

    const accounts = accountsFromResults(result.results, type);
    await prisma.partnerLead.createMany({
      data: accounts.map((a) => ({ ...a, userId, type: run.type, foundBy: `${search.query} (page ${search.page})` })),
      skipDuplicates: true,
    });
    const key = { userId, query: search.query, page: search.page };
    await prisma.partnerSearch.upsert({
      where: { userId_query_page: key },
      create: { ...key, type: run.type, results: result.results.length, found: accounts.length },
      update: {},
    });
    need -= await handOver(userId, run, need);
    return { run: await finish({ ...(need <= 0 ? { status: "done" as const } : {}), searches: { increment: 1 } }) };
  } catch (e) {
    await prisma.partnerRun.updateMany({ where: { id: run.id }, data: { lockedUntil: null } });
    throw e;
  }
}

/** The two DMs: this user's own wording, or the starting ones. */
export async function partnerTemplates(userId: string): Promise<Templates> {
  const own = await prisma.partnerTemplates.findUnique({ where: { userId } });
  return own ? { first: own.first, followUp: own.followUp } : DEFAULT_TEMPLATES;
}

export async function savePartnerTemplates(userId: string, t: Templates): Promise<Templates> {
  const data = { first: t.first.trim(), followUp: t.followUp.trim() };
  await prisma.partnerTemplates.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  return data;
}
