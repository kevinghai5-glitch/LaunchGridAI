// LinkedIn leads, proved offline: no network, no database, no keys.
// Every person and business below is made up.
//
// A  niches and searches   B  who counts as a decision maker
// C  what a lead says      D  no repeats, sign-in and nothing deleted (source)
// E  only people who use LinkedIn   F  Serper's replies

import { existsSync, readFileSync } from "node:fs";
import {
  MAX_SEARCHES_PER_RUN,
  MAX_TARGET,
  MIN_NETWORK,
  NICHES,
  NICHE_LABELS,
  RESULTS_PER_SEARCH,
  clampTarget,
  isDecisionMaker,
  isOnLinkedin,
  locationIn,
  networkIn,
  nextSearch,
  nicheOf,
  peopleFromResults,
  personFromResult,
  profileHandle,
  searchKey,
  searchQuery,
  type Search,
} from "@/lib/linkedin-leads";
import { searchWeb } from "@/lib/serper";

let passed = 0;
const failed: string[] = [];
const check = (name: string, ok: boolean, detail = ""): void => {
  if (ok) passed++;
  else failed.push(`${name}${detail ? ` — ${detail}` : ""}`);
};
const eq = (name: string, got: unknown, want: unknown): void =>
  check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const roofing = nicheOf("Roofing")!;
const ACTIVE = " 500+ connections on LinkedIn.";
const result = (title: string, description = "", url = "https://www.linkedin.com/in/someone-1a2b") => ({ url, title, description });

// ── A ───────────────────────────────────────────────────────────────────────
eq("A1 the 17 industries on reclaimedhq.net, in its order", NICHE_LABELS, [
  "Roofing", "Pest control", "Water restoration", "Garage door repair", "Siding", "Gutters", "Windows & doors", "Fencing",
  "Concrete & masonry", "Pressure washing", "Tree service", "Fire & smoke restoration", "Mold remediation", "Plumbing",
  "HVAC", "Electrical", "Locksmith",
]);
for (const n of NICHES) {
  const title = `Jo Example - Owner at Example ${n.label.replace(" repair", "")} Co`;
  check(`A2 ${n.label} recognises its own trade`, personFromResult(result(title), n) !== null);
}
const walk = (found: (s: Search) => number, max = 1e4): (Search & { found: number })[] => {
  const done: (Search & { found: number })[] = [];
  for (let s = nextSearch(done); s && done.length < max; s = nextSearch(done)) done.push({ ...s, found: found(s) });
  return done;
};
eq("A3 it starts with the wording that found the most in testing", nextSearch([])?.variant, 5);
const everything = walk(() => 1);
eq("A4 a search already done is never handed out again", new Set(everything.map(searchKey)).size, everything.length);
eq("A5 it gets round every city with every wording", everything.length % 3, 0);
eq("A6 and it ends when all are done", nextSearch(everything), null);
eq("A6b a wording that finds nobody in an industry gives way to one that does", walk((s) => (s.variant === 6 ? 8 : 0), 12).slice(-6).map((s) => s.variant), [6, 6, 6, 6, 6, 6]);
check("A6c startup cities come last", !walk(() => 1, 20).some((s) => /^(New York|San Francisco|Toronto),/.test(s.locality)));
check("A6d searches done on Firecrawl don't use up a city here", [0, 1, 2, 3, 4].every((v) => nextSearch([{ locality: everything[0].locality, variant: v, found: 0 }])?.locality === everything[0].locality));
check("A7 no Quebec", !everything.some((s) => /, QC$/.test(s.locality)));
const q = searchQuery(roofing, { locality: "Tampa, FL", variant: 5 });
eq("A8 a search asks for well-connected owners in a city", q, "site:linkedin.com/in roofing owner Tampa Florida followers connections");
check("A8b no quotes: with them some cities come back empty", NICHES.every((n) => !/["()]/.test(n.search)));
check("A9 a Canadian one says so", / Ontario Canada followers/.test(searchQuery(roofing, { locality: "Toronto, ON", variant: 5 })));
eq("A10 the count stays between 1 and the limit", ["20", "0", "", "999", "abc", 1].map(clampTarget), [20, 20, 20, MAX_TARGET, 20, 1]);
check("A11 one run uses at most 75 credits", MAX_SEARCHES_PER_RUN * Math.ceil(RESULTS_PER_SEARCH / 10) <= 75);

// ── B ───────────────────────────────────────────────────────────────────────
for (const yes of ["Owner", "Owner at Example Roofing", "Founder/CEO", "President & Owner", "Co-Founder", "Chief Executive Officer", "Managing Partner", "C.E.O at Example Roofing", "Principal at Example Roofing", "Owner/Vice President"])
  check(`B1 "${yes}" runs the business`, isDecisionMaker(yes));
for (const no of ["Former Owner at Example Roofing", "Vice President of Sales", "Product Owner", "Project Manager at Example Roofing", "Roofing Foreman", "Retired Owner", "Owner's Representative", "HOA President", "Sales Associate", "SVP, President's Club", "Regional President", "HVAC Account Executive Owner", "Ex-CEO", "Owner (former)"])
  check(`B2 "${no}" does not`, !isDecisionMaker(no));
for (const yes of ["Owner-Operator, Plumbing | Ex-PE", "Owner at Example Roofing | Former firefighter"])
  check(`B2b "${yes}" still runs the business`, isDecisionMaker(yes));
for (const no of [] as string[])
  check(`B2 "${no}" does not`, !isDecisionMaker(no));
const no = (name: string, r: ReturnType<typeof result>, niche = roofing) => eq(name, personFromResult(r, niche), null);
no("B3 an employee is left out", result("Jo Example - Estimator at Example Roofing"));
no("B4 another trade is left out", result("Jo Example - Owner at Example Dental"));
no("B5 a company page is left out", result("Example Roofing - Owner", "", "https://www.linkedin.com/company/example-roofing"));
no("B6 a post is left out", result("Jo Example - Owner at Example Roofing", "", "https://www.linkedin.com/posts/jo-example_1"));
no("B7 a profile named after the company is left out", result("Example Roofing LLC - Owner"));
no("B8 someone abroad is left out", result("Jo Example - Owner at Example Roofing", "Jo Example. Owner at Example Roofing. Leeds, United Kingdom."));
no("B9 Quebec is left out", result("Jo Example - Owner at Example Roofing", "Laval, Quebec, Canada."));
no("B10 classic car restoration is not water restoration", result("Jo Example - Owner at Example Auto Restoration"), nicheOf("Water restoration")!);
no("B11 garage doors are not Windows & doors", result("Jo Example - Owner at Example Garage Doors"), nicheOf("Windows & doors")!);
for (const seller of ["Founder at Example Roofing Marketing", "CEO at Example Roofing Supply", "CEO, Example Roofing Software", "President at Example Roofing Contractors Association", "Founder | Helping roofers get more jobs", "CEO | Leads for roofers", "Owner at Example Roofing Consulting", "Owner at Example Roofing Lumber", "President at Example Roofing Building Products", "CEO at Example (AI for roofing)"])
  no(`B11b "${seller}" sells to roofers`, result(`Jo Example - ${seller}`));
no("B11c parking startups are not garage doors", result("Jo Example - CEO at Example Garage Parking"), nicheOf("Garage door repair")!);
no("B11d injection molds are not mold remediation", result("Jo Example - Owner at Example Injection Mold"), nicheOf("Mold remediation")!);
const listing = (title: string, subtitle: string, description = `Location: Tulsa ·${ACTIVE}`) => ({ ...result(title, description), subtitle });
no("B11e someone Google lists in another job now", listing("Jo Example - Investor | Founder and CEO | Roofing", "Tulsa, Oklahoma, United States · Investor · Example Capital"));
no("B11f a trade mentioned in passing is not their trade", result("Jo Example - Owner/Founder Tulsa Entrepreneur", "Owner/Founder Tulsa Entrepreneur. Example Realty. 900 followers 500+ connections. Roofing, American ..."));
no("B11g nor is a job they left", result("Jo Example - Owner at example-units.com", "500+ connections. Owner Example Roofing Aug 2003 - Jan 2019 15 years"));
eq("B12 a UK address is not a profile we want", profileHandle("https://uk.linkedin.com/in/jo-example"), null);
eq("B13 tracking and capitals don't make a new person", profileHandle("https://www.linkedin.com/in/Jo-Example-1A/?trk=x"), "jo-example-1a");

// ── C ───────────────────────────────────────────────────────────────────────
eq(
  "C1 a lead: name, role with the business, city, clean link",
  personFromResult(result("jo example - Owner", "jo example. Owner. Example Roofing Co. Winder, Georgia, United States. 1 follower", "https://www.linkedin.com/in/Jo-Example-1A?trk=x"), roofing),
  { handle: "jo-example-1a", url: "https://www.linkedin.com/in/jo-example-1a", name: "Jo Example", role: "Owner at Example Roofing Co", location: "Winder, GA", connections: null, followers: 1 }
);
eq("C2 letters after a name are dropped", personFromResult(result("Jo Example, CPL - Owner, Example Roofing"), roofing)?.name, "Jo Example");
eq("C3 a headline Google cut short is completed", personFromResult(result("Jo Example - President & Owner at Example ...", "President & Owner at Example Roofing Corp · 20 years in roofing"), roofing)?.role, "President & Owner at Example Roofing Corp");
eq("C4 a current job counts when the headline says nothing", personFromResult(result("Jo Example - Example Roofing", "Experience · Founder/CEO. Example Roofing Co. Sep 2013 - Present 13 years"), roofing)?.role, "Founder/CEO at Example Roofing Co");
const job = personFromResult(listing("Jo Example - Founder & CEO", "Tulsa, Oklahoma, United States · Founder & CEO · Example Roofing"), roofing);
eq("C4b Google's own line fills in the business and the city", [job?.role, job?.location], ["Founder & CEO at Example Roofing", "Tulsa, OK"]);
eq("C4c and the role when the headline has none", personFromResult(listing("Jo Example - Running a roofing business", "Tulsa, Oklahoma, United States · Owner · Example Roofing"), roofing)?.role, "Owner at Example Roofing");
eq("C4d without saying the business twice", personFromResult(listing("Jo Example - Example Roofing", "Tulsa, Oklahoma, United States · Owner Example Roofing · Example Roofing, LLC"), roofing)?.role, "Owner Example Roofing");
for (const [from, to] of [
  ["Student | Founder, Example Roofing | Dad of two", "Founder, Example Roofing"],
  ["CEO | Example Roofing", "CEO | Example Roofing"],
  ["Owner at Example Roofing. Example Roofing", "Owner at Example Roofing"],
  ["President at Example Inc. Roofing", "President at Example Inc. Roofing"],
  ["CEO ★ Example Roofing ★ Dad of two", "CEO | Example Roofing"],
  ["President atExample Roofing", "President at Example Roofing"],
])
  eq(`C4e "${from}" is kept short`, personFromResult(result(`Jo Example - ${from}`, ACTIVE), roofing)?.role, to);
eq("C4f a nickname in brackets is dropped", personFromResult(result("Jo (JJ) Example - Owner at Example Roofing"), roofing)?.name, "Jo Example");
eq("C5 no city stated, no city shown", personFromResult(result("Jo Example - Owner at Example Roofing"), roofing)?.location, null);
eq("C6 a whole country is not a location", locationIn("Location: United States · 500+ connections"), null);
eq("C7 the same person twice on a page is one lead", peopleFromResults([result("Jo Example - Owner at Example Roofing", ACTIVE), result("Jo Example - Owner at Example Roofing", ACTIVE)], roofing).length, 1);
eq("C8 a bare title gets the company LinkedIn lists", personFromResult(result("Jo Example - Owner", "Owner · Experience: Example Roofing Co · Location: Tulsa · 500+ connections"), roofing)?.role, "Owner at Example Roofing Co");
eq("C9 a title that already has one isn't doubled", personFromResult(result("Jo Example - Owner Example Roofing", "Owner Example Roofing · Experience: Example Roofing · Location: Tulsa"), roofing)?.role, "Owner Example Roofing");
eq("C10 the company name doesn't run into the city", locationIn("Example Roofing Tampa, Florida, United States"), "Tampa, FL");
eq("C11 a title in the name is dropped", personFromResult(result("Owner Jo Example - Owner at Example Roofing"), roofing)?.name, "Jo Example");

// ── D ───────────────────────────────────────────────────────────────────────
const read = (f: string): string => readFileSync(f, "utf8");
const schema = read("prisma/schema.prisma");
const io = read("src/lib/linkedin-io.ts");
const routes = ["src/app/api/linkedin-leads/route.ts", "src/app/api/linkedin-leads/[id]/step/route.ts"];
const model = (n: string): string => new RegExp(`model ${n} \\{[\\s\\S]*?\\n\\}`).exec(schema)?.[0] ?? "";
check("D1 one row per profile, for good", /@@unique\(\[userId, handle\]\)/.test(model("LinkedinLead")));
check("D2 a search is recorded once", /@@unique\(\[userId, niche, locality, variant\]\)/.test(model("LinkedinSearch")));
eq("D3 a person is handed to a run in one place, and only while free", io.match(/where: \{ id: \{ in: [^\n]*runId: null \},\n\s*data: \{ runId: run\.id \}/g)?.length, 1);
eq("D4 runId is never written anywhere else", io.match(/data: \{[^\n]*runId/g)?.length, 1);
check("D5 people the older list gave out are skipped", /handedOutBefore\(userId\)[\s\S]*!before\.has\(p\.handle\)/.test(io));
check("D6 one step at a time per run", /lockedUntil: \{ lt: now \}/.test(io) && /lease\.count === 0/.test(io));
check("D7 a run can't use up the month", /run\.searches >= MAX_SEARCHES_PER_RUN/.test(io));
check("D8 it never touches the paid Outscraper account", !/outscraper"/.test(io));
for (const f of [...routes, "src/lib/linkedin-io.ts"]) check(`D9 ${f} never deletes`, !/\.delete(Many)?\(|DELETE FROM/i.test(read(f)));
for (const f of routes) check(`D10 ${f} needs a sign-in`, /getServerSession\(authOptions\)/.test(read(f)) && /status: 401/.test(read(f)));
// The leads page is gone (owner ruling, 2026-12-23: the pipeline does that
// job). The leads are read by the pipeline, which is the only list there is.
const pipelineIo = read("src/lib/pipeline-io.ts");
const sheetPage = read("src/app/(dashboard)/outbound/pipeline/page.tsx");
const gen = read("src/app/(dashboard)/outbound/linkedin-generator.tsx");
check("D11 the pipeline only shows your own leads, handed over by a run", /prisma\.linkedinLead\.findMany\(\{\s+where: \{\s+userId,\s+runId: \{ not: null \}/.test(pipelineIo) && /pipelineView\(session\.user\.id, "linkedin"/.test(sheetPage));
check("D11b there is no separate leads page, and the card links to none", !existsSync("src/app/(dashboard)/outbound/leads") && !/\/outbound\/leads|Open leads|All leads/.test(gen));
check("D12 the page imports only types from the server file", /import type \{[^}]*\} from "@\/lib\/linkedin-io"/.test(gen) && !/firecrawl|serper/i.test(gen));
const serper = read("src/lib/serper.ts");
check("D12b LinkedIn searches go through the shared search", /import \{[^}]*\bsearchWeb\b[^}]*\} from "@\/lib\/serper"/.test(io) && !/creditsRefillOn|FIRECRAWL_API_KEY/.test(io));
check("D12c and the Cold Call owner lookup stays on Firecrawl", /from "@\/lib\/firecrawl"/.test(read("src/lib/owner-name.ts")) && !/serper/i.test(read("src/lib/owner-name.ts")));
check("D12d the Serper key is read on the server and never sent to the page", /process\.env\.SERPER_API_KEY/.test(serper) && !/NEXT_PUBLIC/.test(serper));
check("D12e running out says so, with no refill date", /note: "Serper credits used up"/.test(io) && !/come back/.test(io));
for (const m of ["20261217120000_linkedin_leads", "20261217180000_linkedin_network"]) {
  const sql = read(`prisma/migrations/${m}/migration.sql`).replace(/^--.*$/gm, "");
  check(`D13 ${m} only adds`, !/\bDROP\b|\bDELETE FROM\b|\bTRUNCATE\b|ALTER COLUMN|\bUPDATE "/.test(sql));
}
check("D14 a cleared lead is never handed out", /niche: run\.niche, runId: null, deletedAt: null \}/.test(io));
check("D15 and never comes back: its row keeps the name taken", /skipDuplicates: true/.test(io));
eq("D16 a cleared run never reopens", io.match(/deletedAt: null \}/g)?.length, 3);
check("D17 every page has a way back", /back="\/outbound"/.test(sheetPage));
check("D18 no pop-up on any page", !/MotivationPopup/.test(read("src/app/(dashboard)/layout.tsx")));

// ── E ───────────────────────────────────────────────────────────────────────
eq("E1 500+", networkIn("Location: Tulsa · 500+ connections on LinkedIn."), { connections: 500, followers: null });
eq("E2 followers and connections", networkIn("Tulsa 2K followers 500+ connections"), { connections: 500, followers: 2000 });
eq("E3 commas and decimals", networkIn("1,204 followers 1.5K followers"), { connections: null, followers: 1204 });
eq("E4 1.5K", networkIn("1.5K followers"), { connections: null, followers: 1500 });
eq("E5 nothing stated", networkIn("Location: Tulsa. View Jo Example's profile"), { connections: null, followers: null });
eq("E5b a count Google cut short", networkIn("Experience: Example Roofing · Location: Tulsa · 500+ ..."), { connections: 500, followers: null });
eq("E5c and after the followers", networkIn("Tulsa, Oklahoma 2K followers 500+ ..."), { connections: 500, followers: 2000 });
eq("E5d any other cut-off number is not a count", networkIn("Example Roofing has replaced 500+ ..."), { connections: null, followers: null });
const owner = (d: string): number => peopleFromResults([result("Jo Example - Owner at Example Roofing", d)], roofing).length;
eq("E6 500+ is a lead", owner("500+ connections on LinkedIn."), 1);
eq("E7 so is the minimum", owner(`${MIN_NETWORK} connections on LinkedIn.`), 1);
eq("E8 one fewer is not", owner(`${MIN_NETWORK - 1} connections on LinkedIn.`), 0);
eq("E9 a dead account is not", owner("3 connections on LinkedIn."), 0);
eq("E10 no number means no proof, so not", owner("Location: Tulsa. View Jo Example's profile"), 0);
eq("E11 a following counts too", owner("4K followers"), 1);
eq("E12 the same rule everywhere", [isOnLinkedin({ connections: null, followers: null }), isOnLinkedin({ connections: 12, followers: 900 })], [false, true]);
check("E13 nothing is saved without it", /peopleFromResults\(results, niche\)/.test(io) && !/personFromResult/.test(io));
check("E14 the pipeline puts the best connected first", /connections: true, followers: true,/.test(pipelineIo) && /rank: networkRank\(l\.connections, l\.followers\),/.test(pipelineIo));

// ── F ───────────────────────────────────────────────────────────────────────
// Serper, with made-up replies. Nothing leaves this machine.
async function serperChecks(): Promise<void> {
  const real = { fetch: globalThis.fetch, key: process.env.SERPER_API_KEY };
  let sent: { url: string; init: RequestInit }[] = [];
  const reply = (status: number, body: unknown, headers: Record<string, string> = {}): void => {
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });
    }) as typeof fetch;
  };
  try {
    process.env.SERPER_API_KEY = "made-up";
    const row = (i: number) => ({ title: `Jo Example ${i} - Owner at Example Roofing`, link: `https://www.linkedin.com/in/jo-${i}`, snippet: "Location: Tulsa · 500+ connections on LinkedIn.", subtitle: "Tulsa · Owner · Example Roofing", position: i });
    reply(200, { organic: [row(1), row(2), row(3)] });
    eq("F1 link, title and snippet become url, title and description", await searchWeb("q", 2), {
      ok: true,
      results: [1, 2].map((i) => ({ url: row(i).link, title: row(i).title, description: row(i).snippet, subtitle: row(i).subtitle })),
    });
    const [{ url, init }] = sent;
    eq("F2 it asks Serper the way Serper wants", [url, init.method, (init.headers as Record<string, string>)["X-API-KEY"], init.body], ["https://google.serper.dev/search", "POST", "made-up", '{"q":"q"}']);
    check("F2b never more than 10 at once: the free plan refuses that", !sent.some((s) => /"num"/.test(String(s.init.body))));
    eq("F2c one app search is one credit", [RESULTS_PER_SEARCH, sent.length], [10, 1]);
    sent = [];
    await searchWeb("q", 30);
    eq("F2d more than 10 means more pages", sent.map((s) => s.init.body), ['{"q":"q"}', '{"q":"q","page":2}', '{"q":"q","page":3}']);
    reply(200, { searchParameters: {} });
    eq("F3 no results is an answer, not a failure", await searchWeb("q", 100), { ok: true, results: [] });
    reply(429, { message: "Too many requests" }, { "retry-after": "7" });
    eq("F4 asked to slow down", await searchWeb("q", 100), { ok: false, reason: "rate", retryAfterMs: 7000 });
    reply(400, { message: "Not enough credits", statusCode: 400 });
    eq("F5 out of credits", await searchWeb("q", 100), { ok: false, reason: "credits" });
    reply(400, { message: "Query pattern not allowed for free accounts." });
    eq("F5b a refused search is not 'out of credits'", await searchWeb("q", 100), { ok: false, reason: "failed" });
    reply(403, { message: "Unauthorized.", statusCode: 403 });
    eq("F6 a wrong key is a failure, not 'out of credits'", await searchWeb("q", 100), { ok: false, reason: "failed" });
    reply(502, "<html>bad gateway</html>");
    eq("F7 so is a broken reply", await searchWeb("q", 100), { ok: false, reason: "failed" });
    delete process.env.SERPER_API_KEY;
    sent = [];
    eq("F8 no key, no search", [await searchWeb("q", 100), sent], [{ ok: false, reason: "unconfigured" }, []]);
  } finally {
    globalThis.fetch = real.fetch;
    if (real.key !== undefined) process.env.SERPER_API_KEY = real.key;
  }
}

serperChecks().then(() => {
  console.log(`${passed} passed, ${failed.length} failed`);
  if (failed.length) {
    for (const f of failed) console.error(`  ✗ ${f}`);
    process.exit(1);
  }
});
