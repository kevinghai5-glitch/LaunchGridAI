// Broker, the part that touches the world — SERVER ONLY.
// broker.ts decides who qualifies and what a row says; this file runs the
// searches (Google, through Serper), reads each company's own website, asks
// the free email sources (broker-email-io.ts), and keeps the results.
//
// What it will not do:
//   - fetch linkedin.com. Every page goes through mayFetch first.
//   - pay for a search twice. Every query is saved, and looked up before it
//     is sent (searchOnce).
//   - spend a search on an address. Addresses come from their own site, their
//     federal filing, the free finders and the free mailbox check.
//   - ask a finder or the checker the same thing twice. Every answer is saved
//     (asked / keep), and each service's free allowance is counted from them.
//   - fetch a site twice. A company's scan is stamped and kept on its row.
//   - repeat a company. One row per name and one per domain, cleared ones
//     included, enforced by the database.

import { Prisma, type BrokerCompany, type BrokerRun } from "@prisma/client";
import { dayOf } from "@/lib/pipeline";
import { brokerEmailed, brokerStages } from "@/lib/pipeline-io";
import { prisma } from "@/lib/prisma";
import { csvCell } from "@/lib/call-queue-csv";
import { domainOf, withDeadline } from "@/lib/lead-gen";
import { scanSitePages } from "@/lib/lead-io";
import { searchReady, searchWeb, type SerperSearch } from "@/lib/serper";
import type { SearchResult } from "@/lib/linkedin-leads";
import { fetchSitemap, fetchWebsitePage } from "@/lib/website-analyzer";
import { CHECK_MS, FINDER_MS, askFinder, askRegistry, checkMailbox, serviceOn, servicesOn, type Answer } from "@/lib/broker-email-io";
import { FINDER_READS, REGISTRY, finderSubject, mcIn, nameParts, officerLeader, officerNames, qevRead, registryAsk, registryPick, usdotIn, type Refusal } from "@/lib/broker-email";
import {
  CHECKER,
  CSV_HEADERS,
  FINDERS,
  addressPages,
  addressesIn,
  companyFromResult,
  csvRows,
  emailFor,
  emailOpen,
  findQuery,
  finderOf,
  formatOf,
  addressMatch,
  guessEmail,
  guessOrder,
  hookFor,
  inCanada,
  isProvince,
  isTheirSite,
  linesOf,
  siteGuesses,
  laneOf,
  laneShown,
  leaderFromResults,
  leaderGuesses,
  leaderLinks,
  leaderQuery,
  learnedFormat,
  linkedinSearchUrl,
  localParts,
  mayFetch,
  nextFind,
  searchCap,
  siteFacts,
  siteQuery,
  sitemapLinks,
  skippedIndustry,
  websiteFromResults,
  namesOn,
  siteIsTheirs,
  sitesFromResults,
  someoneElses,
  type Check,
  type Lane,
  type PublishedEmail,
  type SitePage,
  type StackSignal,
} from "@/lib/broker";

/** Longer than the step route's 60s, so a live step always outlasts its lease. */
const LEASE_MS = 65_000;
/** Companies filled in per step, side by side. */
const BATCH = 3;
const PAGE_MS = 5000;
/** A whole page: team sections often sit past the default 120,000 characters. */
const PAGE_CHARS = 1_500_000;
const RESULTS = 10;
/** Past this, a slow site gets no more pages asked of it. */
const SITE_MS = 22_000;
/** How long one step may run. Nothing is sent to a service that might answer
 *  after this; the next step carries on from what was kept. Under the step
 *  route's 60s. */
const STEP_MS = 55_000;
const DAY_MS = 86_400_000;

export interface BrokerRunView {
  id: string;
  lane: string;
  target: number;
  found: number;
  running: boolean;
  /** Why it stopped short, when it did. */
  note: string | null;
}

export const brokerReady = (): boolean => searchReady();

function dropsOf(raw: Prisma.JsonValue | null): Record<string, number> {
  const out: Record<string, number> = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw)) if (typeof v === "number") out[k] = v;
  }
  return out;
}

async function view(run: BrokerRun): Promise<BrokerRunView> {
  const found = await prisma.brokerCompany.count({ where: { runId: run.id } });
  return {
    id: run.id,
    lane: run.lane,
    target: run.target,
    found,
    running: run.status === "running",
    note: run.note,
  };
}

const isToday = (run: BrokerRun): boolean => dayOf(run.createdAt) === dayOf(new Date());

/** The last run. One left unfinished on an earlier day is over: carrying it on
 *  would file the new companies under that day. */
export async function latestBrokerRun(userId: string): Promise<BrokerRunView | null> {
  const run = await prisma.brokerRun.findFirst({ where: { userId, deletedAt: null }, orderBy: { createdAt: "desc" } });
  if (!run) return null;
  const last = await view(run);
  return isToday(run) ? last : { ...last, running: false };
}

/** Start a run. The one still going is handed back when it is the same list,
 *  asked for today. Any other is ended first. What it found is kept, and a
 *  company it found but hadn't filled in goes to the next list in its lane. */
export async function startBrokerRun(userId: string, lane: string, target: number): Promise<BrokerRunView> {
  const going = await prisma.brokerRun.findMany({ where: { userId, status: "running", deletedAt: null }, orderBy: { createdAt: "desc" } });
  const same = going.find((r) => r.lane === lane && r.target === target && isToday(r));
  if (same) return view(same);
  if (going.length) await prisma.brokerRun.updateMany({ where: { id: { in: going.map((r) => r.id) } }, data: { status: "done" } });
  return view(await prisma.brokerRun.create({ data: { userId, lane, target } }));
}

// ---------------------------------------------------------------------------
// Searching, once
// ---------------------------------------------------------------------------

type Searched = SerperSearch | { ok: true; results: SearchResult[]; repeat: true };

const resultsOf = (raw: Prisma.JsonValue | null): SearchResult[] =>
  Array.isArray(raw)
    ? raw.flatMap((r) =>
        r && typeof r === "object" && !Array.isArray(r) && typeof r.url === "string" && typeof r.title === "string"
          ? [{ url: r.url, title: r.title, description: typeof r.description === "string" ? r.description : "", ...(typeof r.subtitle === "string" ? { subtitle: r.subtitle } : {}) }]
          : []
      )
    : [];

/** One Google search, unless this exact query has been sent before: then
 *  nothing is sent, and what it found the first time is handed back for free.
 *  Every search is saved with its results, so one that was paid for is never
 *  sent again or lost. A search that fails costs nothing, isn't saved, and can
 *  be tried again. */
async function searchOnce(
  userId: string,
  s: { kind: "find" | "site" | "leader" | "email"; query: string; lane: string; locality?: string; variant?: number; companyId?: string }
): Promise<Searched> {
  const before = await prisma.brokerSearch.findUnique({ where: { userId_query: { userId, query: s.query } }, select: { found: true } });
  if (before) return { ok: true, results: resultsOf(before.found), repeat: true };
  const r = await searchWeb(s.query, RESULTS);
  if (r.ok) {
    await prisma.brokerSearch
      .create({ data: { userId, ...s, results: r.results.length, found: r.results as unknown as Prisma.InputJsonValue } })
      .catch((e) => {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
      });
  }
  return r;
}

/** What a search found the first time, for free. */
const savedResults = async (userId: string, query: string): Promise<SearchResult[]> =>
  resultsOf((await prisma.brokerSearch.findUnique({ where: { userId_query: { userId, query } }, select: { found: true } }))?.found ?? null);

// ---------------------------------------------------------------------------
// Reading a company's own site
// ---------------------------------------------------------------------------

/** Their own site, read for free with native fetch. It stops asking for pages
 *  as soon as one names who runs the company:
 *    1. the existing scan (lead-io): home page plus contact, about and team
 *       pages. If the home page doesn't answer, once more a moment later.
 *    2. leadership and team pages linked from any page read so far.
 *    3. the same kind of page listed in the site's own sitemap.
 *    4. pages linked from those (an About page that leads to Leadership).
 *    5. the addresses leadership pages usually live at. */
export async function readSite(
  website: string,
  name: string,
  lane: Lane
): Promise<{ pages: SitePage[]; extra: SitePage[]; emails: PublishedEmail[]; people: string[] }> {
  if (!mayFetch(website)) return { pages: [], extra: [], emails: [], people: [] };
  const started = Date.now();
  let { scan, pages } = await scanSitePages(website, name, mayFetch, PAGE_CHARS);
  if (!pages.length) {
    await new Promise((r) => setTimeout(r, 1500));
    ({ scan, pages } = await scanSitePages(website, name, mayFetch, PAGE_CHARS));
  }
  if (!pages.length) return { pages: [], extra: [], emails: [], people: [] };

  const all: SitePage[] = [...pages];
  const asked = new Set(all.map((p) => p.url));
  const empty = { html: "", text: "" };
  /** Fetch these, and keep the ones that are real pages not read already (a
   *  site that answers every address with its home page adds nothing). */
  const read = async (urls: readonly string[]): Promise<SitePage[]> => {
    const fresh = urls.filter((u) => mayFetch(u) && !asked.has(u));
    for (const u of fresh) asked.add(u);
    const got = await Promise.all(fresh.map(async (url) => ({ url, ...(await withDeadline(fetchWebsitePage(url, PAGE_MS, PAGE_CHARS).catch(() => empty), PAGE_MS, empty)) })));
    const added: SitePage[] = [];
    for (const p of got) {
      const same = (q: SitePage): boolean => q.text === p.text && Math.abs(q.html.length - p.html.length) < 200;
      if ((p.html || p.text) && !all.some(same) && !added.some(same)) added.push(p);
    }
    all.push(...added);
    return added;
  };
  const named = (): boolean => siteFacts(all, { name }, lane).leader !== null;
  const inTime = (): boolean => Date.now() - started < SITE_MS;
  const linked = (from: readonly SitePage[], most: number): string[] =>
    Array.from(new Set(from.flatMap((p) => leaderLinks(p.html, website, Array.from(asked), most)))).slice(0, most);

  let last = await read(linked(all, 4));
  if (!named() && inTime()) {
    const origin = new URL(website).origin;
    const first = mayFetch(origin) ? await fetchSitemap(`${origin}/sitemap.xml`, PAGE_MS) : "";
    const top = sitemapLinks(first, website, Array.from(asked));
    const below = await Promise.all(top.maps.filter(mayFetch).map((m) => fetchSitemap(m, PAGE_MS)));
    const listed = [...top.pages, ...below.flatMap((xml) => sitemapLinks(xml, website, Array.from(asked)).pages)];
    last = [...last, ...(await read(listed.slice(0, 4)))];
  }
  if (!named() && inTime()) last = await read(linked(last, 3));
  if (!named() && inTime()) await read(leaderGuesses(website, Array.from(asked)));

  // Last, the pages that tend to print an address. They are read for
  // addresses only: a news or privacy page names other people, so it never
  // gets a say in who runs the company.
  const told = all.length;
  if (inTime()) await read(addressPages(website, Array.from(asked)));

  const emails: PublishedEmail[] = [...scan.emails];
  for (const p of all) {
    for (const email of addressesIn(`${p.html}\n${p.text}`)) if (!emails.some((e) => e.email === email)) emails.push({ email, url: p.url });
  }
  return { pages: all.slice(0, told), extra: all.slice(told), emails, people: namesOn(all) };
}

/** For a company whose site was read before addresses were looked for this
 *  widely: only the address pages that weren't read then. */
async function readAddresses(website: string, already: readonly string[]): Promise<{ pages: string[]; emails: PublishedEmail[]; people: string[] }> {
  if (!mayFetch(website)) return { pages: [], emails: [], people: [] };
  const host = domainOf(website);
  const empty: { html: string; text: string; finalUrl?: string } = { html: "", text: "" };
  const got = await Promise.all(
    addressPages(website, already).map(async (url) => ({ url, ...(await withDeadline(fetchWebsitePage(url, PAGE_MS, PAGE_CHARS).catch(() => empty), PAGE_MS, empty)) }))
  );
  // A page that sent us to another site isn't theirs.
  const theirs = got.filter((p) => (p.html || p.text) && (!p.finalUrl || domainOf(p.finalUrl) === host));
  const emails: PublishedEmail[] = [];
  for (const p of theirs) {
    for (const email of addressesIn(`${p.html}\n${p.text}`)) if (!emails.some((e) => e.email === email)) emails.push({ email, url: p.url });
  }
  return { pages: theirs.map((p) => p.url), emails, people: namesOn(theirs, -1) };
}

// ---------------------------------------------------------------------------
// One company, filled in
// ---------------------------------------------------------------------------

/** Their website for free: the addresses their name suggests, kept only when
 *  the page there is theirs (isTheirSite). A redirect is followed to where it
 *  lands, as long as that address still carries their name. Null when none
 *  fits; then it takes a search. */
async function guessSite(c: BrokerCompany, lane: Lane): Promise<string | null> {
  const guesses = siteGuesses({ name: c.name, country: c.country === "CA" ? "CA" : "US", linkedinUrl: c.linkedinUrl });
  const empty = { html: "", text: "" };
  const pages = await Promise.all(guesses.map((url) => withDeadline(fetchWebsitePage(url, PAGE_MS, PAGE_CHARS).catch(() => empty), PAGE_MS, empty)));
  for (let i = 0; i < guesses.length; i++) {
    const page: { html: string; text: string; finalUrl?: string } = pages[i];
    if (!page.html || !isTheirSite(`${page.text}\n${linesOf(page.html).join("\n")}`, c, lane)) continue;
    const landed = page.finalUrl && mayFetch(page.finalUrl) ? page.finalUrl : guesses[i];
    const moved = domainOf(landed) !== domainOf(guesses[i]);
    if (moved && !addressMatch(domainOf(landed) ?? "", c.name)) continue;
    return `${new URL(landed).origin}/`;
  }
  return null;
}

type Stop = "credits" | "rate" | "failed" | "cap";
interface Filled {
  id: string;
  ready: boolean;
  drop?: string;
  stop?: Stop;
  waitMs?: number;
}
interface Budget {
  /** Take one search from the run's allowance; false when there is none left. */
  spend(): boolean;
  /** Give it back: the search failed, or was never sent. */
  refund(): void;
}

const stopOf = (r: Extract<SerperSearch, { ok: false }>): Pick<Filled, "stop" | "waitMs"> =>
  r.reason === "rate"
    ? { stop: "rate", waitMs: Math.min(r.retryAfterMs ?? 15_000, 60_000) }
    : { stop: r.reason === "credits" ? "credits" : "failed" };

const isRepeat = (e: unknown): boolean => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
const publishedOf = (raw: Prisma.JsonValue | null): PublishedEmail[] =>
  Array.isArray(raw) ? raw.flatMap((e) => (e && typeof e === "object" && !Array.isArray(e) && typeof e.email === "string" && typeof e.url === "string" ? [{ email: e.email, url: e.url }] : [])) : [];
const stackOf = (raw: Prisma.JsonValue | null): StackSignal[] =>
  Array.isArray(raw) ? raw.flatMap((s) => (s && typeof s === "object" && !Array.isArray(s) && typeof s.name === "string" && typeof s.url === "string" ? [{ name: s.name, url: s.url }] : [])) : [];

/** Website, then their site, then who runs it, then their email. Each part is
 *  stamped as it is done, so a company picked up again carries on where it
 *  stopped and nothing is paid for or fetched twice. */
async function fill(userId: string, lane: Lane, row: BrokerCompany, budget: Budget, until: number): Promise<Filled> {
  let c = row;
  const save = async (data: Prisma.BrokerCompanyUncheckedUpdateInput): Promise<void> => {
    c = await prisma.brokerCompany.update({ where: { id: c.id }, data });
  };
  const leaveOut = async (reason: string): Promise<Filled> => {
    await save({ dropReason: reason });
    return { id: c.id, ready: false, drop: reason };
  };

  // Found before the list was US only: nothing is spent on it.
  if (inCanada(c)) return leaveOut("canada");

  // 1. Their website. Free first: the address their name suggests, if the page
  // there is theirs. Only when that fails, one search.
  if (!c.siteSearchedAt && !c.website) {
    const website = await guessSite(c, lane);
    if (website) {
      try {
        await save({ siteSearchedAt: new Date(), website, websiteHow: "guessed", domain: domainOf(website) });
      } catch (e) {
        if (!isRepeat(e)) throw e;
        await save({ siteSearchedAt: new Date(), dropReason: "repeat" });
        return { id: c.id, ready: false, drop: "repeat" };
      }
    }
  }
  if (!c.siteSearchedAt) {
    if (!budget.spend()) return { id: c.id, ready: false, stop: "cap" };
    const r = await searchOnce(userId, { kind: "site", query: siteQuery(c), lane: lane.id, companyId: c.id });
    if (!r.ok) {
      budget.refund();
      return { id: c.id, ready: false, ...stopOf(r) };
    }
    if ("repeat" in r) budget.refund();
    const site = websiteFromResults(r.results, c);
    // The same results sometimes say who runs it. Free: the search is paid for.
    const who = leaderFromResults(r.results, c);
    const found = {
      siteSearchedAt: new Date(),
      linkedinUrl: c.linkedinUrl ?? site?.linkedinUrl ?? null,
      industry: c.industry ?? site?.industry ?? null,
      ...(who ? { leaderName: who.name, leaderTitle: who.title, leaderSource: who.url } : {}),
    };
    try {
      await save({ ...found, website: site?.website ?? null, websiteHow: site?.how ?? null, domain: site ? domainOf(site.website) : null });
    } catch (e) {
      if (!isRepeat(e)) throw e;
      // Another row already has this domain: the same company under another name.
      await save({ ...found, dropReason: "repeat" });
      return { id: c.id, ready: false, drop: "repeat" };
    }
  }
  if (!c.website || !c.domain) return leaveOut("noSite");
  const domain = c.domain;
  if (inCanada(c)) return leaveOut("canada");
  const skip = skippedIndustry(c.name, c.industry);
  if (skip) return leaveOut(`skip:${skip}`);

  // 2. Their own site: read once.
  if (!c.scannedAt) {
    const site = await readSite(c.website, c.name, lane);
    const facts = siteFacts(site.pages, c, lane);
    const results = c.websiteHow === "guessed" ? [] : await savedResults(userId, siteQuery(c));
    const on = (r: SearchResult, host: string): boolean => `.${domainOf(r.url) ?? ""}`.endsWith(`.${host}`);
    const shown = results.filter((r) => on(r, domain)).map((r) => `${r.title}\n${r.description}`);
    const theirs = siteIsTheirs(site.pages, c, lane, c.websiteHow, shown.join("\n"));
    if (!theirs) {
      // The next likeliest site among the same results, in the next step. They
      // are paid for, so no search is spent. Whoever the wrong site named as
      // the boss goes with it.
      const sites = sitesFromResults(results, c).map((s) => ({ ...s, host: domainOf(s.website) ?? "" }));
      const tried = sites.findIndex((s) => s.host === domain);
      for (let i = tried + 1; tried >= 0 && i < sites.length; i++) {
        const { website, how, host } = sites[i];
        if (inCanada({ country: c.country, domain: host })) continue;
        const who = leaderFromResults(results.filter((r) => !sites.slice(0, i).some((s) => on(r, s.host))), c);
        try {
          await save({ website, websiteHow: how, domain: host, leaderName: who?.name ?? null, leaderTitle: who?.title ?? null, leaderSource: who?.url ?? null });
          return { id: c.id, ready: false };
        } catch (e) {
          // Another company has that one.
          if (!isRepeat(e)) throw e;
        }
      }
      // Given back, for the company it does belong to.
      await save({ scannedAt: new Date(), domain: null });
      return leaveOut("noSite");
    }
    // Their own site first; then what Google's results said in step 1.
    const fromSearch = c.leaderName && c.leaderSource ? { name: c.leaderName, title: c.leaderTitle ?? "", url: c.leaderSource } : null;
    const leader = facts.leader ?? fromSearch;
    const email = leader ? emailFor(leader.name, domain, site.emails, site.people) : null;
    const guess = leader && !email ? guessEmail(leader.name, domain, site.emails, facts.staff, site.people) : null;
    const words = [...site.pages, ...site.extra].map((p) => p.text).join("\n");
    await save({
      scannedAt: new Date(),
      // The address pages were read in the same pass.
      addressScanAt: new Date(),
      usdot: lane.id === "freight" ? usdotIn(words) : null,
      mc: lane.id === "freight" ? mcIn(words) : null,
      pages: [...facts.pages, ...site.extra.map((p) => p.url)],
      emails: site.emails as unknown as Prisma.InputJsonValue,
      people: site.people,
      stack: facts.stack as unknown as Prisma.InputJsonValue,
      leaderName: leader?.name ?? null,
      leaderTitle: leader?.title ?? null,
      leaderSource: leader?.url ?? null,
      email: email?.email ?? null,
      emailSource: email?.url ?? null,
      emailKind: email ? "site" : null,
      emailGuess: guess?.email ?? null,
      emailGuessWhy: guess?.why ?? null,
    });
    if (!laneShown(lane, c) && !facts.laneShown) return leaveOut("lane");
  }

  // 2b. Freight: the company's own federal filing, free. It can name who runs
  // the company before a search is spent on that.
  if (lane.id === "freight" && !c.registryAt) c = await registry(userId, c);
  const filing = c.registry;
  if (filing && typeof filing === "object" && !Array.isArray(filing) && typeof filing.state === "string" && isProvince(filing.state)) return leaveOut("canada");

  // 3. Their site names nobody: one search of LinkedIn profiles as Google
  // shows them. LinkedIn itself is never fetched.
  if (!c.leaderName && !c.leaderSearchedAt) {
    if (!budget.spend()) return { id: c.id, ready: false, stop: "cap" };
    const r = await searchOnce(userId, { kind: "leader", query: leaderQuery(c), lane: lane.id, companyId: c.id });
    if (!r.ok) {
      budget.refund();
      return { id: c.id, ready: false, ...stopOf(r) };
    }
    if ("repeat" in r) budget.refund();
    const who = leaderFromResults(r.results, c);
    const published = publishedOf(c.emails);
    const email = who ? emailFor(who.name, domain, published, c.people) : null;
    const guess = who && !email ? guessEmail(who.name, domain, published, [], c.people) : null;
    await save({
      leaderSearchedAt: new Date(),
      ...(who
        ? {
            leaderName: who.name,
            leaderTitle: who.title,
            leaderSource: who.url,
            email: email?.email ?? null,
            emailSource: email?.url ?? null,
            emailKind: email ? "site" : null,
            emailGuess: guess?.email ?? null,
            emailGuessWhy: guess?.why ?? null,
          }
        : {}),
    });
  }

  // 4. Their address, from the free sources. No search is spent on it.
  const found = await address(userId, c, until);
  c = found.row;
  // Out of time part-way: what was done is kept, the next step carries on. Only
  // once, though. A mail server too slow to answer would hold up the whole list
  // for good, so after a full step on its address the company goes in as it is,
  // and "Find emails" can try it again.
  if (found.later && !row.scannedAt) return { id: c.id, ready: false };

  // Nobody to write to and nowhere to write: not a lead (owner ruling,
  // 2026-12-27). It stays on file, and the list goes on to the next company.
  if (!c.leaderName && !c.email) return leaveOut("noOwner");

  await save({ hook: hookFor({ ...c, stack: stackOf(c.stack) }) });
  return { id: c.id, ready: true };
}

// ---------------------------------------------------------------------------
// Their address, from the free sources
// ---------------------------------------------------------------------------

const update = (id: string, data: Prisma.BrokerCompanyUncheckedUpdateInput): Promise<BrokerCompany> => prisma.brokerCompany.update({ where: { id }, data });

/** What a service said the first time it was asked this, if it ever was. */
async function asked(userId: string, service: string, subject: string): Promise<Answer | null> {
  const row = await prisma.brokerLookup.findUnique({ where: { userId_service_subject: { userId, service, subject } }, select: { answer: true } });
  const a = row?.answer;
  return a && typeof a === "object" && !Array.isArray(a) && typeof a.status === "number" ? { status: a.status, body: a.body ?? null } : null;
}

/** Keep an answer, so the same thing is never asked of that service again. */
async function keep(userId: string, companyId: string, service: string, subject: string, charged: boolean, answer: Answer): Promise<void> {
  await prisma.brokerLookup.create({ data: { userId, companyId, service, subject, charged, answer: answer as unknown as Prisma.InputJsonValue } }).catch((e) => {
    if (!isRepeat(e)) throw e;
  });
}

/** How much of a service's free allowance is used: a finder's found addresses
 *  over the last 30 days, the checker's checks over the last 24 hours. */
async function used(userId: string, service: string): Promise<number> {
  const since = new Date(Date.now() - (service === CHECKER.id ? DAY_MS : 30 * DAY_MS));
  return prisma.brokerLookup.count({ where: { userId, service, charged: true, createdAt: { gte: since } } });
}

/** Why a service can't answer today, in words, when it is one he can do
 *  something about. Being slow or busy isn't. */
function sayOut(out: Set<string>, name: string, reason: Refusal): void {
  if (reason === "quota") out.add(`${name}'s free allowance is used up`);
  if (reason === "key") out.add(`${name} refused its key`);
}

/** One mailbox check, unless this address was checked before. Null when the
 *  checker is off, has no checks left today, has no time left in this step,
 *  or didn't answer: the address is then simply not checked yet. */
async function checkOnce(userId: string, companyId: string, email: string, until: number, out: Set<string>): Promise<Check | null> {
  if (!serviceOn(CHECKER.env)) return null;
  const before = await asked(userId, CHECKER.id, email);
  if (before) {
    const was = qevRead(before.status, before.body);
    return was.ok ? was.check : null;
  }
  if (Date.now() + CHECK_MS > until || (await used(userId, CHECKER.id)) >= CHECKER.free) return null;
  const got = await checkMailbox(email);
  const read = got ? qevRead(got.status, got.body) : null;
  if (read && !read.ok) sayOut(out, CHECKER.name, read.reason);
  if (!got || !read || !read.ok) return null;
  // "unknown" is free and often a slow mail server: not kept, so it can be asked again.
  if (read.check !== "unknown") await keep(userId, companyId, CHECKER.id, email, read.charged, got);
  return read.check;
}

/** Freight: the company's own federal filing, read once. It can name who runs
 *  the company when their site didn't, and it can hold their address. A
 *  registry that is busy isn't stamped, so it is asked again another time. */
async function registry(userId: string, c: BrokerCompany): Promise<BrokerCompany> {
  const ask = registryAsk(c);
  if (!ask) return update(c.id, { registryAt: new Date() });
  let got = await asked(userId, REGISTRY.id, ask.subject);
  if (!got) {
    got = await askRegistry(ask);
    if (!got || got.status !== 200) return c;
    await keep(userId, c.id, REGISTRY.id, ask.subject, false, got);
  }
  const record = registryPick(got.body, c, ask.byNumber);
  // An officer is only taken as the decision maker when the site named nobody
  // and the filing gives them a title that says so.
  const officer = record && !c.leaderName ? officerLeader(record.officers, record.url) : null;
  const who = c.leaderName ?? officer?.name ?? null;
  // The address on the filing can be the other officer's, or a colleague's.
  const people = record ? Array.from(new Set([...c.people, ...officerNames(record.officers)])) : c.people;
  const own = record?.email && who && c.domain && !c.email ? emailFor(who, c.domain, [{ email: record.email, url: record.url }], people) : null;
  const guess = officer && !own && c.domain ? guessEmail(officer.name, c.domain, publishedOf(c.emails), [], people) : null;
  return update(c.id, {
    registryAt: new Date(),
    registry: record ? (record as unknown as Prisma.InputJsonValue) : Prisma.JsonNull,
    people,
    ...(officer ? { leaderName: officer.name, leaderTitle: officer.title, leaderSource: officer.url } : {}),
    ...(own ? { email: own.email, emailSource: own.url, emailKind: "fmcsa", emailGuess: null, emailGuessWhy: null } : guess ? { emailGuess: guess.email, emailGuessWhy: guess.why } : {}),
  });
}

/** Their address, cheapest source first: more of their own site, then each
 *  free finder in turn, then a mailbox check of the likeliest formats.
 *  `later` is true when this step ran out of time part-way. `out` collects the
 *  services that turned it away. */
export async function address(userId: string, row: BrokerCompany, until: number, out: Set<string> = new Set()): Promise<{ row: BrokerCompany; later: boolean }> {
  let c = row;
  if (!c.website || !c.domain) return { row: c, later: false };
  const domain = c.domain;

  // More of their own site, once. A row filled in from now on had this done
  // when its site was read.
  if (!c.addressScanAt) {
    const more = await readAddresses(c.website, c.pages);
    const published = publishedOf(c.emails);
    for (const e of more.emails) if (!published.some((x) => x.email === e.email)) published.push(e);
    const people = Array.from(new Set([...c.people, ...more.people]));
    const own = c.leaderName && !c.email ? emailFor(c.leaderName, domain, published, people) : null;
    const learned = c.leaderName && !c.email && !own && !c.emailGuessWhy?.startsWith("same format as") ? learnedFormat(c.leaderName, domain, published, []) : null;
    const format = learned && c.leaderName ? localParts(c.leaderName)[learned.format] : undefined;
    const local = format && c.leaderName && !someoneElses(`${format}@${domain}`, c.leaderName, people) ? format : undefined;
    c = await update(c.id, {
      addressScanAt: new Date(),
      pages: [...c.pages, ...more.pages],
      emails: published as unknown as Prisma.InputJsonValue,
      people,
      ...(own
        ? { email: own.email, emailSource: own.url, emailKind: "site", emailGuess: null, emailGuessWhy: null, emailCheck: null, emailCheckBy: null }
        : local && learned
          ? { emailGuess: `${local}@${domain}`, emailGuessWhy: `same format as ${learned.from}` }
          : {}),
    });
  }
  const who = c.leaderName ? nameParts(c.leaderName) : null;
  if (!who || !c.leaderName) return { row: c, later: false };
  const leader = c.leaderName;

  // The finders, in turn, until one has it. A miss costs nothing.
  for (const f of FINDERS) {
    if (c.email) break;
    if (!serviceOn(f.env) || c.emailAsked.includes(f.id)) continue;
    const subject = finderSubject(who.full, domain);
    let got = await asked(userId, f.id, subject);
    const fresh = !got;
    if (!got) {
      if ((await used(userId, f.id)) >= f.free) continue;
      if (Date.now() + FINDER_MS[f.id] > until) return { row: c, later: true };
      got = await askFinder(f.id, who, domain);
    }
    const read = got ? FINDER_READS[f.id](got.status, got.body) : null;
    // No answer, or a refusal (allowance spent, too fast, key refused):
    // nothing was charged, and it can be asked another time.
    if (read && !read.ok) sayOut(out, f.name, read.reason);
    if (!got || !read || !read.ok) continue;
    if (fresh) await keep(userId, c.id, f.id, subject, read.hit !== null, got);
    const tried = { emailAsked: [...c.emailAsked, f.id] };
    if (!read.hit) {
      c = await update(c.id, tried);
      continue;
    }
    // It could be somebody else's who works there. On to the next.
    if (someoneElses(read.hit.email, leader, c.people)) {
      c = await update(c.id, tried);
      continue;
    }
    // Whatever the finder says of it, the mailbox is checked when it can be.
    const verdict = await checkOnce(userId, c.id, read.hit.email, until, out);
    if (verdict === "invalid") {
      // The mailbox doesn't exist: the finder was wrong. On to the next.
      c = await update(c.id, tried);
      continue;
    }
    c = await update(c.id, {
      ...tried,
      email: read.hit.email,
      emailSource: read.hit.seenAt,
      emailKind: f.id,
      emailCheck: verdict ?? read.hit.status,
      emailCheckBy: verdict ? CHECKER.name : f.name,
      emailGuess: null,
      emailGuessWhy: null,
    });
  }

  // A finder's address the checker hasn't seen (it was off, or out of checks
  // that day).
  if (c.email && finderOf(c.emailKind) && c.emailCheckBy !== CHECKER.name && serviceOn(CHECKER.env)) {
    const verdict = await checkOnce(userId, c.id, c.email, until, out);
    if (verdict === "invalid") c = await update(c.id, { email: null, emailSource: null, emailKind: null, emailCheck: null, emailCheckBy: null });
    else if (verdict) c = await update(c.id, { emailCheck: verdict, emailCheckBy: CHECKER.name });
  }

  // Still nothing: is one of the likeliest formats a real mailbox? It stays a
  // guess either way; the check only says whether that mailbox exists.
  if (!c.email && serviceOn(CHECKER.env) && !c.emailAsked.includes(CHECKER.id)) {
    const learned = c.emailGuess && c.emailGuessWhy?.startsWith("same format as") ? formatOf(c.emailGuess, leader) : null;
    const order = guessOrder(leader, domain, learned, c.people);
    let settled: Prisma.BrokerCompanyUncheckedUpdateInput | null = null;
    let rejected = 0;
    for (const email of order) {
      const verdict = await checkOnce(userId, c.id, email, until, out);
      if (verdict === "invalid") {
        rejected++;
        continue;
      }
      // Not answered: left for another time.
      if (verdict === null || verdict === "unknown") break;
      settled =
        verdict === "valid"
          ? { emailGuess: email, emailGuessWhy: c.emailGuess === email ? c.emailGuessWhy : "one of the three usual formats", emailCheck: "valid", emailCheckBy: CHECKER.name }
          : { emailGuess: c.emailGuess ?? email, emailCheck: "catchAll", emailCheckBy: CHECKER.name };
      break;
    }
    // Their server turned every one of them away: none of the usual formats exists.
    if (!settled && order.length > 0 && rejected === order.length) settled = { emailGuess: null, emailGuessWhy: null, emailCheck: "invalid", emailCheckBy: CHECKER.name };
    if (settled) c = await update(c.id, { ...settled, emailAsked: [...c.emailAsked, CHECKER.id] });
    else if (order.length > 0 && Date.now() + CHECK_MS > until) return { row: c, later: true };
  }
  return { row: c, later: false };
}

// ---------------------------------------------------------------------------
// One step of a run
// ---------------------------------------------------------------------------

export interface StepOutcome {
  run: BrokerRunView;
  /** Wait this long before the next step: the search asked us to slow down. */
  waitMs?: number;
  /** The search didn't answer. Nothing was used up; try again. */
  failed?: boolean;
}

/** One bounded step: fill in up to three companies already found, or, when
 *  none are waiting, run ONE search for more. The page calls it until the run
 *  is done. */
export async function stepBrokerRun(userId: string, id: string): Promise<StepOutcome | null> {
  const now = new Date();
  const lease = await prisma.brokerRun.updateMany({
    where: { id, userId, status: "running", OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
    data: { lockedUntil: new Date(now.getTime() + LEASE_MS) },
  });
  const run = await prisma.brokerRun.findFirst({ where: { id, userId } });
  if (!run) return null;
  if (lease.count === 0) return { run: await view(run), waitMs: 3000 };

  const lane = laneOf(run.lane);
  const cap = searchCap(run.target);
  const until = now.getTime() + STEP_MS;
  let spent = 0;
  const budget: Budget = {
    spend: () => (run.searches + spent < cap ? (spent++, true) : false),
    refund: () => void spent--,
  };
  const drops = dropsOf(run.drops);
  const leftOut = (reason: string): void => void (drops[reason] = (drops[reason] ?? 0) + 1);
  const finish = async (data: { status?: "done"; note?: string } = {}): Promise<BrokerRunView> =>
    view(await prisma.brokerRun.update({ where: { id: run.id }, data: { ...data, searches: { increment: spent }, drops, lockedUntil: null } }));
  const capped = `Stopped at ${cap} searches, the limit for a list of ${run.target}. Press Find to keep going.`;
  const stopped = async (o: Pick<Filled, "stop" | "waitMs">): Promise<StepOutcome> => {
    if (o.stop === "credits") return { run: await finish({ status: "done", note: "Serper credits used up" }) };
    if (o.stop === "cap") return { run: await finish({ status: "done", note: capped }) };
    if (o.stop === "rate") return { run: await finish(), waitMs: o.waitMs };
    return { run: await finish(), failed: true };
  };

  // A list belongs to the day it was asked for. One still open the next day
  // ends here, or its new companies would be filed under yesterday.
  if (!isToday(run)) return { run: await finish({ status: "done", note: "That list ended with the day. Press Find to start today's." }) };

  try {
    let need = run.target - (await prisma.brokerCompany.count({ where: { runId: run.id } }));
    if (need <= 0 || !lane) return { run: await finish({ status: "done" }) };

    // Companies already found and waiting: fill them in.
    const waiting = await prisma.brokerCompany.findMany({
      where: { userId, lane: run.lane, runId: null, dropReason: null, deletedAt: null },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: Math.min(need, BATCH),
    });
    if (waiting.length) {
      const filled = await Promise.all(waiting.map((c) => fill(userId, lane, c, budget, until)));
      for (const f of filled) if (f.drop) leftOut(f.drop);
      const { count } = await prisma.brokerCompany.updateMany({
        where: { id: { in: filled.filter((f) => f.ready).map((f) => f.id) }, userId, runId: null },
        data: { runId: run.id },
      });
      need -= count;
      if (need <= 0) return { run: await finish({ status: "done" }) };
      const stop = filled.find((f) => f.stop);
      return stop ? stopped(stop) : { run: await finish() };
    }

    // Nobody waiting: one search for more companies.
    const done = await prisma.brokerSearch.findMany({ where: { userId, kind: "find", lane: run.lane }, select: { locality: true, variant: true } });
    const find = nextFind(
      lane,
      done.flatMap((d) => (d.locality !== null && d.variant !== null ? [{ locality: d.locality, variant: d.variant }] : []))
    );
    if (!find) return { run: await finish({ status: "done", note: "Every city has been searched for this lane." }) };
    if (!budget.spend()) return stopped({ stop: "cap" });
    const query = findQuery(lane, find);
    const result = await searchOnce(userId, { kind: "find", query, lane: lane.id, locality: find.locality, variant: find.variant });
    if (!result.ok) {
      budget.refund();
      return stopped(stopOf(result));
    }
    if ("repeat" in result) budget.refund();

    // Every rule that can be judged from the LinkedIn snippet is judged here,
    // before a search or a fetch is spent on the company.
    const companies = [];
    for (const r of result.results) {
      const hit = companyFromResult(r);
      if (!hit) continue;
      if ("drop" in hit) leftOut(hit.drop);
      else if (!laneShown(lane, hit.company)) leftOut("lane");
      else companies.push({ ...hit.company, userId, lane: lane.id, foundBy: query });
    }
    // Somebody already on file, under any lane, is left exactly as they are.
    await prisma.brokerCompany.createMany({ data: companies, skipDuplicates: true });
    return { run: await finish() };
  } catch (e) {
    await prisma.brokerRun.updateMany({ where: { id: run.id }, data: { lockedUntil: null } });
    throw e;
  }
}

// ---------------------------------------------------------------------------
// The board
// ---------------------------------------------------------------------------

export interface BrokerRow {
  id: string;
  name: string;
  lane: string;
  website: string | null;
  domain: string | null;
  websiteHow: string | null;
  city: string | null;
  state: string | null;
  founded: number | null;
  band: string;
  /** The Google search that showed the LinkedIn page those came from. */
  foundBy: string;
  snippet: string;
  linkedinUrl: string | null;
  leaderName: string | null;
  leaderTitle: string | null;
  leaderSource: string | null;
  email: string | null;
  emailSource: string | null;
  emailKind: string | null;
  emailGuess: string | null;
  emailGuessWhy: string | null;
  /** What a mailbox check said of the address, and who ran it. */
  emailCheck: string | null;
  emailCheckBy: string | null;
  /** True while a free source that is switched on could still add to it. */
  emailOpen: boolean;
  /** Freight: the address on the company's federal filing, when it isn't
   *  already shown as the decision maker's own. */
  filing: { email: string; filed: string | null; url: string } | null;
  /** LinkedIn's people search for the decision maker. A link, never fetched. */
  linkedinSearch: string;
  stack: StackSignal[];
  hook: string | null;
  status: string;
}

/** One press of Find that still has companies on it. */
export interface BrokerList {
  id: string;
  lane: string;
  createdAt: Date;
  count: number;
}

/** Every list, newest first: the tabs on the board. */
export async function brokerLists(userId: string): Promise<BrokerList[]> {
  const runs = await prisma.brokerRun.findMany({
    where: { userId, deletedAt: null, companies: { some: { deletedAt: null } } },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { companies: { where: { deletedAt: null } } } } },
  });
  return runs.map((r) => ({ id: r.id, lane: r.lane, createdAt: r.createdAt, count: r._count.companies }));
}

/** How ready a row is to work: an address first, then a name. */
const ready = (c: { email: string | null; leaderName: string | null }): number => (c.email ? 0 : c.leaderName ? 1 : 2);

/** True while something free could still be added to a row's address: pages of
 *  their site not read for one yet, a freight filing not looked up, or a
 *  finder or the checker not asked. */
const needsAddress = (c: BrokerCompany, on: readonly string[]): boolean =>
  Boolean(c.website && c.domain) && (!c.addressScanAt || (c.lane === "freight" && !c.registryAt) || emailOpen(c, on));

const filingOf = (c: BrokerCompany): BrokerRow["filing"] => {
  const r = c.registry;
  if (!r || typeof r !== "object" || Array.isArray(r) || typeof r.email !== "string" || typeof r.url !== "string" || r.email === c.email) return null;
  return { email: r.email, filed: typeof r.filed === "string" ? r.filed : null, url: r.url };
};

/** One list's companies, the ones he can act on first. */
export async function brokerRows(userId: string, runId: string): Promise<BrokerRow[]> {
  const rows = await prisma.brokerCompany.findMany({ where: { userId, runId, deletedAt: null }, orderBy: [{ name: "asc" }, { id: "asc" }] });
  rows.sort((a, b) => ready(a) - ready(b));
  const on = servicesOn();
  const stages = await brokerStages(userId, rows);
  return rows.map((c) => ({
    id: c.id,
    name: c.name,
    lane: c.lane,
    website: c.website,
    domain: c.domain,
    websiteHow: c.websiteHow,
    city: c.city,
    state: c.state,
    founded: c.founded,
    band: c.band,
    foundBy: c.foundBy,
    snippet: c.snippet,
    linkedinUrl: c.linkedinUrl,
    leaderName: c.leaderName,
    leaderTitle: c.leaderTitle,
    leaderSource: c.leaderSource,
    email: c.email,
    emailSource: c.emailSource,
    emailKind: c.emailKind,
    emailGuess: c.emailGuess,
    emailGuessWhy: c.emailGuessWhy,
    emailCheck: c.emailCheck,
    emailCheckBy: c.emailCheckBy,
    emailOpen: needsAddress(c, on),
    filing: filingOf(c),
    linkedinSearch: linkedinSearchUrl(c.leaderName ?? "CEO", c.name),
    stack: stackOf(c.stack),
    hook: c.hook,
    status: stages.get(c.id) ?? c.status,
  }));
}

/** Clear a company, or bring it back. Clearing only stamps the row: it stays
 *  in the table for good, so the company can never be found again. */
export async function clearBrokerCompany(userId: string, id: string, cleared: boolean): Promise<boolean> {
  const { count } = await prisma.brokerCompany.updateMany({
    where: { id, userId, runId: { not: null } },
    data: { deletedAt: cleared ? new Date() : null },
  });
  return count > 0;
}

/** The free services that are switched on and have some allowance left. */
async function servicesLeft(userId: string): Promise<string[]> {
  const on = servicesOn();
  const spent = await Promise.all(on.map((id) => used(userId, id)));
  return on.filter((id, i) => spent[i] < (finderOf(id)?.free ?? CHECKER.free));
}

/** A company's place in the order "Find emails" goes through them. */
const placeOf = (c: BrokerCompany): string => `${c.runId}:${c.id}`;

/** The companies on the pipeline whose address another free lookup could still
 *  find or confirm, made on this day (null: any day). Not the ones that are
 *  over: closed, or not interested. Not the ones already emailed either: the
 *  address on the row has to stay the one that was written to. */
async function openForEmail(userId: string, day: string | null, services?: readonly string[]): Promise<BrokerCompany[]> {
  const [rows, on] = await Promise.all([
    prisma.brokerCompany.findMany({
      where: { userId, runId: { not: null }, deletedAt: null, run: { deletedAt: null }, website: { not: null }, domain: { not: null } },
      include: { run: { select: { createdAt: true } } },
    }),
    services ?? servicesLeft(userId),
  ]);
  const [stages, emailed] = await Promise.all([brokerStages(userId, rows), brokerEmailed(userId)]);
  return rows
    .filter((c) => !emailed.has(c.id) && (!day || (c.run && dayOf(c.run.createdAt) === day)) && !["closed", "dead"].includes(stages.get(c.id) ?? "") && ((!c.email && !c.addressScanAt) || emailOpen(c, on)))
    .sort((a, b) => (placeOf(a) < placeOf(b) ? -1 : 1));
}

/** The services that have reached their free limit, in words, when there are
 *  companies here they could still have tried. */
async function spentServices(userId: string, day: string | null): Promise<string[]> {
  const [on, left] = [servicesOn(), await servicesLeft(userId)];
  const spent = on.filter((id) => !left.includes(id));
  if (!spent.length) return [];
  const [could, can] = await Promise.all([openForEmail(userId, day, on), openForEmail(userId, day, left)]);
  if (could.length <= can.length) return [];
  return spent.map((id) => (id === CHECKER.id ? `${CHECKER.name}'s free checks for today are used up` : `${finderOf(id)?.name ?? id}'s free allowance is used up`));
}

/** The number on the "Find emails" button. */
export const openEmailCount = async (userId: string, day: string | null): Promise<number> => (await openForEmail(userId, day)).length;

export interface EmailStep {
  /** Companies this press hasn't got to yet. */
  left: number;
  /** Addresses found in this step. */
  found: number;
  /** True when an address on the page is no longer what it was. */
  changed?: boolean;
  /** Where the next step starts. Null when every company has had its turn. */
  next: string | null;
  /** This step ran out of time: ask again from the same place first. */
  later?: boolean;
  /** Services that turned it away, in words. */
  out?: string[];
  /** Something else is working on this list right now. Try again shortly. */
  busy?: boolean;
}

/** One step of "Find emails": up to three companies, after the place the last
 *  step ended. Every company gets one turn per press, so one that a quiet
 *  service can't answer for never holds up the rest. It spends no search. */
export async function stepBrokerEmails(userId: string, day: string | null, from: string | null): Promise<EmailStep> {
  const now = new Date();
  const ahead = (await openForEmail(userId, day)).filter((c) => !from || placeOf(c) > from);
  const runId = ahead[0]?.runId;
  if (!runId) {
    const spent = await spentServices(userId, day);
    return { left: 0, found: 0, next: null, ...(spent.length ? { out: spent } : {}) };
  }
  const batch = ahead.filter((c) => c.runId === runId).slice(0, BATCH);
  const lease = await prisma.brokerRun.updateMany({
    where: { id: runId, userId, OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
    data: { lockedUntil: new Date(now.getTime() + LEASE_MS) },
  });
  if (lease.count === 0) return { left: ahead.length, found: 0, next: from, busy: true };
  try {
    const until = now.getTime() + STEP_MS;
    const out = new Set<string>();
    const after = await Promise.all(
      batch.map(async (c) => {
        const filed = c.lane === "freight" && !c.registryAt ? await registry(userId, c) : c;
        return address(userId, filed, until, out);
      })
    );
    const left = ahead.length - batch.length;
    if (!left) for (const why of await spentServices(userId, day)) out.add(why);
    return {
      left,
      found: after.filter((a, i) => a.row.email && !batch[i].email).length,
      next: left ? placeOf(batch[batch.length - 1]) : null,
      changed: after.some((a, i) => a.row.email !== batch[i].email || a.row.emailGuess !== batch[i].emailGuess || a.row.emailCheck !== batch[i].emailCheck),
      ...(after.some((a) => a.later) ? { later: true } : {}),
      ...(out.size ? { out: Array.from(out) } : {}),
    };
  } finally {
    await prisma.brokerRun.updateMany({ where: { id: runId }, data: { lockedUntil: null } });
  }
}

/** The rows whose address is published, or found and its mailbox confirmed,
 *  for the email tool. */
export async function brokerCsv(userId: string, filter: { runId?: string; lane?: string; status?: string }): Promise<string> {
  const rows = await prisma.brokerCompany.findMany({
    where: {
      userId,
      runId: filter.runId ?? { not: null },
      deletedAt: null,
      email: { not: null },
      ...(filter.lane ? { lane: filter.lane } : {}),
    },
    orderBy: [{ run: { createdAt: "desc" } }, { name: "asc" }],
  });
  // The status is the pipeline's stage, so it is read and filtered from there.
  const stages = await brokerStages(userId, rows);
  const staged = rows.map((r) => ({ ...r, status: stages.get(r.id) ?? r.status })).filter((r) => !filter.status || r.status === filter.status);
  const lines = [CSV_HEADERS.map((h) => csvCell(h, false)).join(",")];
  for (const cells of csvRows(staged)) lines.push(cells.map((cell) => csvCell(cell)).join(","));
  return `${lines.join("\r\n")}\r\n`;
}
