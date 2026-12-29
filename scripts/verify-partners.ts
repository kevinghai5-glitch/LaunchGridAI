// Instagram partners, proved offline: no network, no database, no keys.
// Every account below is made up.
//
// A  types, phrases and searches   B  reading a result
// C  who is kept and who is dropped   D  DM templates
// E  the source: no repeats, sign-in, nothing deleted, instagram.com never fetched
// F  the shared search: SerpApi first, then Serper

import { existsSync, readFileSync } from "node:fs";
import {
  DEFAULT_TARGET,
  DEFAULT_TEMPLATES,
  MAX_FOLLOWERS,
  MAX_PAGES,
  MAX_SEARCHES_PER_RUN,
  MAX_TARGET,
  MIN_FOLLOWERS,
  PARTNER_TYPES,
  RESULTS_PER_SEARCH,
  TRADES,
  accountsFromResults,
  bioIn,
  clampTarget,
  dmName,
  fillTemplate,
  followersIn,
  followersLabel,
  handleOf,
  handleOfResult,
  nameIn,
  nextSearch,
  readResult,
  searchQuery,
  typeName,
  typeOf,
  websiteIn,
  worksWith,
  type Search,
} from "@/lib/partner-leads";
import { NICHE_LABELS } from "@/lib/linkedin-leads";
import { forgetSerpapiRest, searchWeb, shownAddress } from "@/lib/serper";

let passed = 0;
const failed: string[] = [];
const check = (name: string, ok: boolean, detail = ""): void => {
  if (ok) passed++;
  else failed.push(`${name}${detail ? ` — ${detail}` : ""}`);
};
const eq = (name: string, got: unknown, want: unknown): void =>
  check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const agencies = typeOf("agencies")!;
const coaches = typeOf("coaches")!;
const crm = typeOf("crm")!;
const result = (handle: string, title: string, description: string) => ({ url: `https://www.instagram.com/${handle}/`, title, description });
const TAIL = " • Instagram photos and videos";

// ── A ───────────────────────────────────────────────────────────────────────
eq("A1 the three types, in order", PARTNER_TYPES.map((t) => t.label), ["Agencies", "Coaches", "CRM consultants"]);
eq("A1b what a row calls each", ["agencies", "coaches", "crm"].map(typeName), ["Agency", "Coach", "CRM consultant"]);
eq("A2 the trades are the 17 the site sells to", TRADES.map((x) => x.label).sort(), [...NICHE_LABELS].sort());
eq("A2b every type looks for home service as a whole first, then every trade", PARTNER_TYPES.map((x) => [x.phrases[0], TRADES.filter((d) => !x.phrases.some((p) => p.includes(d.search))).map((d) => d.label)]), [["home service marketing agency", []], ["home service business coach", []], ["CRM for contractors", []]]);
check("A2c roofing is one phrase of many", PARTNER_TYPES.every((x) => x.phrases.filter((p) => /roof/i.test(p)).length === 1 && new Set(x.phrases).size === x.phrases.length));
eq("A3 a query is site:instagram.com plus the phrase", searchQuery("roofing marketing"), "site:instagram.com roofing marketing");
eq("A4 10 by default, 50 at most", [DEFAULT_TARGET, MAX_TARGET, clampTarget("7"), clampTarget(0), clampTarget(400), clampTarget("abc")], [10, 50, 7, 10, 50, 10]);
eq("A5 a run stops at 25 searches", MAX_SEARCHES_PER_RUN, 25);
{
  const walk = (results: (s: Search) => number, max = 500): (Search & { results: number })[] => {
    const done: (Search & { results: number })[] = [];
    for (let s = nextSearch(agencies, done); s && done.length < max; s = nextSearch(agencies, done)) done.push({ ...s, results: results(s) });
    return done;
  };
  const full = walk(() => RESULTS_PER_SEARCH);
  eq("A6 it starts with the first phrase, page 1", full[0], { query: "site:instagram.com home service marketing agency", page: 1, results: 10 });
  eq("A6b every phrase gets page 1 before any gets page 2", full.map((s) => s.page), [1, 2, 3, 4, 5].flatMap((p) => agencies.phrases.map(() => p)));
  eq("A7 phrases and pages rotate, and it ends", full.length, agencies.phrases.length * MAX_PAGES);
  eq("A8 no search is ever repeated", new Set(full.map((s) => `${s.query}|${s.page}`)).size, full.length);
  const thin = walk((s) => (s.query.endsWith("plumbing marketing agency") ? 3 : RESULTS_PER_SEARCH));
  eq("A9 a phrase whose page came back short is not asked for another", thin.filter((s) => s.query.endsWith("plumbing marketing agency")).map((s) => s.page), [1]);
  eq("A10 with every search done there is nothing left", nextSearch(agencies, full), null);
}

// ── B ───────────────────────────────────────────────────────────────────────
eq("B1 the handle is the first part of the path", [
  "https://www.instagram.com/examplemarketing/",
  "https://instagram.com/Example.Coach",
  "https://www.instagram.com/example_crm/?hl=en",
  "https://m.instagram.com/examplemarketing",
].map(handleOf), ["examplemarketing", "example.coach", "example_crm", "examplemarketing"]);
eq("B2 posts, reels and Instagram's own pages are skipped", [
  "https://www.instagram.com/p/Cabc123/",
  "https://www.instagram.com/reel/Cabc123/",
  "https://www.instagram.com/reels/Cabc123/",
  "https://www.instagram.com/explore/tags/roofing/",
  "https://www.instagram.com/stories/examplemarketing/1/",
  "https://www.instagram.com/tv/Cabc123/",
  "https://www.instagram.com/examplemarketing/p/Cabc123/",
  "https://www.instagram.com/examplemarketing/reel/Cabc123/",
  "https://www.instagram.com/accounts/login/",
].map(handleOf), Array(9).fill(null));
eq("B2b so is anything that isn't Instagram", ["https://www.facebook.com/examplemarketing", "https://notinstagram.com/examplemarketing", "not a url", ""].map(handleOf), [null, null, null, null]);
{
  // Google sometimes hands back its own redirect in place of the address.
  const hidden = "https://www.google.com/goto?url=made-up";
  eq("B2c a hidden address: the profile's title still states the handle", [
    handleOfResult({ url: hidden, title: "Example Roofing Marketing (@Example.Marketing)" }),
    handleOfResult({ url: hidden, title: `Example Roofing Marketing (@examplemarketing)${TAIL}` }),
  ], ["example.marketing", "examplemarketing"]);
  eq("B2d …and a post's or a reel's title is a caption, so it is skipped", [
    handleOfResult({ url: hidden, title: "Roofing marketing doesn't have to be complicated ..." }),
    handleOfResult({ url: hidden, title: "Example Marketing (@examplemarketing) on Instagram: \"New reel\"" }),
    handleOfResult({ url: hidden, title: "Roofing Marketing Agency • 1.6K reels on Instagram" }),
  ], [null, null, null]);
  eq("B2e a post is a post, whatever its title says", [
    handleOfResult({ url: "https://www.instagram.com/p/Cabc123/", title: "Example Marketing (@examplemarketing)" }),
    handleOfResult({ url: "https://www.example.com/page", title: "Example Marketing (@examplemarketing)" }),
  ], [null, null]);
  eq("B2f the address Google displays is used when it is whole, and never guessed when it is cut short", [
    shownAddress(hidden, "https://www.instagram.com › examplemarketing"),
    shownAddress(hidden, "https://www.instagram.com › reel › Cabc123"),
    shownAddress(hidden, "https://www.instagram.com › popular › roofing-market..."),
    shownAddress(hidden, "3 likes  ·  6 months ago"),
    shownAddress("https://www.instagram.com/examplemarketing/", "https://www.instagram.com › other"),
  ], ["https://www.instagram.com/examplemarketing", "https://www.instagram.com/reel/Cabc123", hidden, hidden, "https://www.instagram.com/examplemarketing/"]);
  check("B2g an account behind a hidden address is kept like any other", "account" in readResult({ url: hidden, title: "Example Roofing Marketing (@examplemarketing)", description: "Premier growth agency for roofers. examplemarketing.com. Follow." }, typeOf("agencies")!));
  eq("B2h …with Instagram's own button taken off its bio", bioIn("Premier growth agency for roofers. examplemarketing.com. Follow."), "Premier growth agency for roofers. examplemarketing.com.");
}
eq('B3 "12.5K Followers" and "1,204 followers"', [followersIn("12.5K Followers, 1,204 Following, 350 Posts"), followersIn("1,204 followers"), followersIn("850 Followers"), followersIn("1.2M Followers"), followersIn("10K+ followers")], [12500, 1204, 850, 1200000, 10000]);
eq("B3b Following is not Followers, and no count is no count", [followersIn("1,204 Following, 350 Posts"), followersIn("Roofing marketing tips")], [null, null]);
eq("B3c how a count is shown", [followersLabel(12500), followersLabel(1204), followersLabel(850), followersLabel(100000), followersLabel(null)], ["12.5K", "1.2K", "850", "100K", "unknown"]);
eq("B4 the display name", [
  nameIn(`Example Roofing Marketing (@examplemarketing)${TAIL}`, ""),
  nameIn("Instagram", "12.5K Followers, 1,204 Following, 350 Posts - See Instagram photos and videos from Jo Example (@jo.example)"),
  nameIn(`(@examplemarketing)${TAIL}`, ""),
], ["Example Roofing Marketing", "Jo Example", null]);
eq("B5 the bio", [
  bioIn('12.5K Followers, 1,204 Following, 350 Posts - Example Marketing (@examplemarketing) on Instagram: "We book roofers 30 jobs a month. examplemarketing.com"'),
  bioIn("12.5K Followers, 1,204 Following, 350 Posts - See Instagram photos and videos from Example Marketing (@examplemarketing)"),
], ["We book roofers 30 jobs a month. examplemarketing.com", ""]);
eq("B6 the website, never an email address or Instagram itself", [websiteIn("We book roofers. examplemarketing.com"), websiteIn("DM us or jo@examplemarketing.com"), websiteIn("See instagram.com/explore then linktr.ee/example."), websiteIn("No link here")], ["examplemarketing.com", null, "linktr.ee/example", null]);

/** One made-up agency bio for each trade on the site. */
const SERVED = [
  ["HVAC", "Helping HVAC companies grow with Google Ads"], ["plumbing", "More leads for plumbers"], ["pest control", "Online marketing for pest control companies"],
  ["pressure washing", "Pressure washing marketing"], ["exterior cleaning", "Leads for exterior cleaning companies"], ["water restoration", "SEO for water damage restoration"], ["restoration", "Acme Restoration Marketing"], ["electrical", "Google Ads for electricians"],
  ["tree service", "Tree service leads"], ["garage door", "Garage door marketing"], ["concrete", "Leads for concrete companies"], ["masonry", "Masonry marketing"],
  ["fencing", "Marketing for fence companies"], ["gutters", "Gutter leads on demand"], ["siding", "Siding leads on demand"], ["windows & doors", "Window and door marketing"],
  ["locksmith", "Locksmith SEO"], ["fire & smoke", "Fire damage leads"], ["mold", "Mold remediation marketing"],
] as const;

// ── C ───────────────────────────────────────────────────────────────────────
const AGENCY = result("examplemarketing", `Example Roofing Marketing (@examplemarketing)${TAIL}`, '12.5K Followers, 1,204 Following, 350 Posts - Example Roofing Marketing (@examplemarketing) on Instagram: "Marketing agency for roofers. More booked jobs. examplemarketing.com"');
const COACH = result("jo.example", `Jo Example | Roofing Business Coach (@jo.example)${TAIL}`, '8,450 Followers, 600 Following, 900 Posts - Jo Example (@jo.example) on Instagram: "I coach roofing owners to $5M."');
const ROOFER = result("exampleroofing", `Example Roofing (@exampleroofing)${TAIL}`, '2,300 Followers, 400 Following, 210 Posts - Example Roofing (@exampleroofing) on Instagram: "Licensed & insured roofing contractor. Free estimates. Marketing our best work."');
eq("C1 an agency is kept, with everything read from the result", readResult(AGENCY, agencies), {
  account: {
    handle: "examplemarketing",
    url: "https://www.instagram.com/examplemarketing/",
    name: "Example Roofing Marketing",
    followers: 12500,
    bio: "Marketing agency for roofers. More booked jobs. examplemarketing.com",
    website: "examplemarketing.com",
  },
});
{
  const kept = readResult(COACH, coaches);
  check("C2 a coach is kept", "account" in kept && kept.account.handle === "jo.example" && kept.account.followers === 8450);
}
eq("C3 a roofing company is dropped", readResult(ROOFER, agencies), { drop: "a home service company" });
for (const phrase of ["Licensed roofers since 1998", "Fully insured", "Free estimate today", "Free inspection", "Free roof inspections", "Residential & commercial roofing", "Commercial and residential", "Call for a quote", "Family-owned since 1998", "24/7 emergency service", "Same-day repair"]) {
  eq(`C3b "${phrase}" marks a home service company`, readResult(result("exampleco", `Example Co (@exampleco)${TAIL}`, `900 Followers - Roofing marketing done right. ${phrase}.`), agencies), { drop: "a home service company" });
}
eq("C4 it has to fit the type", readResult(result("examplefan", `Roofing Memes (@examplefan)${TAIL}`, "5,000 Followers - Daily roofing memes for roofers."), agencies), { drop: "not this type" });
eq("C4b …and work with home service", readResult(result("exampledental", `Dental Marketing Agency (@exampledental)${TAIL}`, "5,000 Followers - Marketing for dentists."), agencies), { drop: "no home service" });
for (const bio of ["Marketing with concrete results", "Hair restoration marketing", "Websites that open doors", "SEO for med spas"]) {
  eq(`C4d "${bio}" is not home service`, readResult(result("examplemisc", `Example (@examplemisc)${TAIL}`, `2,000 Followers - ${bio}`), agencies), { drop: "no home service" });
}
eq("C4e a sports fencing coach is not home service", readResult(result("examplefencing", `Example Fencing Coach (@examplefencing)${TAIL}`, "2,000 Followers - Fencing coach and academy"), coaches), { drop: "no home service" });
eq("C4c a coach is not an agency", readResult(COACH, crm), { drop: "not this type" });
for (const [word, snippet] of [["roofing", "SEO for roofing companies"], ["roofers", "Marketing agency for roofers"], ["contractors", "Marketing for contractors"], ["home service", "Home service marketing agency"], ["the trades", "Branding for the trades"], ...SERVED] as const) {
  check(`C5 "${word}" is enough`, "account" in readResult(result("examplefit", `Example (@examplefit)${TAIL}`, `2,000 Followers - ${snippet}`), agencies));
}
eq("C6 under 500 followers is dropped", readResult(result("examplesmall", `Small Roofing Marketing (@examplesmall)${TAIL}`, "499 Followers - Marketing for roofers"), agencies), { drop: "under 500 followers" });
eq("C6b over 100K is dropped", readResult(result("examplebig", `Big Roofing Marketing (@examplebig)${TAIL}`, "100.1K Followers - Marketing for roofers"), agencies), { drop: "over 100K followers" });
eq("C6c 500 and 100K themselves are kept", [MIN_FOLLOWERS, MAX_FOLLOWERS, "account" in readResult(result("exampleedge", `Edge Roofing Marketing (@exampleedge)${TAIL}`, "500 Followers - Marketing for roofers"), agencies), "account" in readResult(result("exampleedge", `Edge Roofing Marketing (@exampleedge)${TAIL}`, "100K Followers - Marketing for roofers"), agencies)], [500, 100000, true, true]);
{
  const unknown = readResult(result("examplenocount", `Roofing Marketing Co (@examplenocount)${TAIL}`, "Marketing agency for roofers and contractors."), agencies);
  check("C7 no count in the snippet: kept, and shown as unknown", "account" in unknown && unknown.account.followers === null && followersLabel(unknown.account.followers) === "unknown");
}
eq("C8 a post is not an account, whatever it says", readResult({ ...AGENCY, url: "https://www.instagram.com/p/Cabc123/" }, agencies), { drop: "not an account" });
eq("C9 the same handle twice in one page is kept once", accountsFromResults([AGENCY, { ...AGENCY, url: "https://www.instagram.com/ExampleMarketing" }, ROOFER], agencies).map((a) => a.handle), ["examplemarketing"]);
check("C10 a CRM consultant is kept", "account" in readResult(result("examplecrm", `Example Automations (@examplecrm)${TAIL}`, "3,100 Followers - GoHighLevel CRM setups for roofing contractors."), crm));

// ── D ───────────────────────────────────────────────────────────────────────
eq("D1 the first DM, word for word", DEFAULT_TEMPLATES.first, "Yo, skipping the part where I pretend to love your last post.\n\nYou know a bunch of {niche}. I install custom AI infrastructure into their backend. If you intro me to one, they sign, you get 20% of what they pay upfront.\n\nYou don't sell it and you don't do any of the work.\n\nYou in or nah?");
eq("D1b the follow-up, word for word", DEFAULT_TEMPLATES.followUp, "Yo, it's the 20% guy. Still down if you are.");
eq("D2 {name} is the first word of the display name", [dmName("Jo Example | Roofing Coach", "jo.example"), dmName("🏠 Jo Example", "jo.example"), dmName("Jo, Roofing Coach", "jo.example")], ["Jo", "Jo", "Jo"]);
eq("D2b …or the handle when there isn't one", [dmName(null, "jo.example"), dmName("", "jo.example"), dmName("✨🔥", "jo.example")], ["jo.example", "jo.example", "jo.example"]);
const acct = (name: string | null, handle: string, bio = "") => ({ name, handle, bio });
eq("D3 filled in", fillTemplate("{name}: you know a bunch of {niche}.", acct("Jo Example", "jo.example", "SEO for roofing companies")), "Jo: you know a bunch of roofers.");
for (const [who, a] of [
  ["roofers", acct("Example Roofing Marketing", "examplemarketing")],
  ["plumbers", acct("Example Digital", "exampledigital", "More booked jobs for plumbers")],
  ["HVAC companies", acct(null, "hvacgrowthexample", "Book a call")],
  ["plumbers and HVAC companies", acct("Example", "exampleads", "Google Ads for HVAC and plumbing")],
  ["HVAC and pest control companies", acct("Example", "exampleads", "Google Ads for HVAC and pest control")],
  ["restoration companies", acct("Example", "exampleads", "Leads for water damage and fire damage restoration")],
  ["home service businesses", acct("Example Home Services Marketing", "examplehome", "We love roofers")],
  ["home service businesses", acct("Example", "exampleads", "Helping HVAC and other home service businesses grow")],
  ["home service businesses", acct("Example", "exampleads", "HVAC, plumbing, electrical and more")],
  ["contractors", acct("Example", "exampleads", "Websites for contractors")],
  ["roofers", acct("Example", "exampleads", "Websites for roofing contractors")],
  ["home service businesses", acct("Jo Example", "jo.example", "Business coach")],
] as const) eq(`D3b "${a.name} ${a.bio}" works with ${who}`, worksWith(a), who);
check('D4 it says "custom AI infrastructure", never "AI system"', /custom AI infrastructure/.test(DEFAULT_TEMPLATES.first) && !/AI system/i.test(DEFAULT_TEMPLATES.first + DEFAULT_TEMPLATES.followUp));

// ── E ───────────────────────────────────────────────────────────────────────
const read = (path: string): string => readFileSync(path, "utf8");
const PURE = read("src/lib/partner-leads.ts");
const IO = read("src/lib/partner-io.ts");
const START = read("src/app/api/partner-leads/route.ts");
const STEP = read("src/app/api/partner-leads/[id]/step/route.ts");
const TEMPLATES = read("src/app/api/partner-leads/templates/route.ts");
const CARD = read("src/app/(dashboard)/outbound/instagram/partner-generator.tsx");
// The partners page is gone (owner ruling, 2026-12-23: the pipeline does that
// job). What is left on the page: the finder, the pipeline, and the two DMs.
const PAGE = read("src/app/(dashboard)/outbound/instagram/page.tsx");
const DMS = read("src/app/(dashboard)/outbound/instagram/dm-templates.tsx");
const SHEET = read("src/components/pipeline/PipelineSheet.tsx");
const PIPELINE_IO = read("src/lib/pipeline-io.ts");
const SCHEMA = read("prisma/schema.prisma");
const SERVER = [PURE, IO, START, STEP, TEMPLATES, PAGE, PIPELINE_IO, read("src/lib/serper.ts")];
const ALL = [...SERVER, CARD, DMS];
/** The partner files themselves (the shared search is checked in F). */
const OWN = [PURE, IO, START, STEP, TEMPLATES, PAGE, CARD, DMS];

check("E1 the rules are pure: no database, no network", !/from "@\/lib\/prisma"|@prisma\/client|\bfetch\(|process\.env/.test(PURE));
{
  // The only requests the server makes are the two search services.
  const fetches = SERVER.flatMap((s) => s.match(/\bfetch\([^)]*\)?/g) ?? []);
  check("E2 nothing on the server fetches instagram.com", SERVER.every((s) => !/fetch\([^)]*instagram/i.test(s)) && fetches.length === 2, `${fetches.length} fetches`);
  eq("E2b the only hosts it asks", (read("src/lib/serper.ts").match(/https:\/\/[a-z0-9.-]+/g) ?? []).sort(), ["https://google.serper.dev", "https://serpapi.com"]);
  check("E2c the profile is only ever a link the browser opens, in a new tab", /reach: \{ href: l\.url,/.test(PIPELINE_IO) && /<a href=\{r\.action\.href\} target="_blank" rel="noopener noreferrer"/.test(SHEET));
}
check("E3 no Instagram API and no paid scraper", OWN.every((s) => !/graph\.instagram|graph\.facebook|apify|phantombuster|rapidapi|outscraper|firecrawl/i.test(s)));
check("E4 nothing follows, likes or DMs for you", ALL.every((s) => !/\/friendships\/|\/web\/likes\/|direct_v2|\/follow\/|autoFollow|sendDm/i.test(s)));
check("E5 no AI call", ALL.every((s) => !/openai|anthropic|chat\.completions/i.test(s)));
check("E6 nothing is ever deleted", ALL.every((s) => !/\.delete\(|\.deleteMany\(|DELETE FROM/i.test(s)));
check("E7 a handle is one row for good, across every run and type", /model PartnerLead \{[^}]*@@unique\(\[userId, handle\]\)/.test(SCHEMA) && /skipDuplicates: true/.test(IO));
check("E7b a row is handed to one run for good", /where: \{ id: \{ in: spare\.map\(\(s\) => s\.id\) \}, userId, runId: null \}/.test(IO));
check("E8 a search already done is never done again", /model PartnerSearch \{[^}]*@@unique\(\[userId, query, page\]\)/.test(SCHEMA) && /prisma\.partnerSearch\.upsert\(/.test(IO) && /update: \{\}/.test(IO));
check("E9 the run stops at the cap even if it is short", /if \(run\.searches >= MAX_SEARCHES_PER_RUN\)/.test(IO));
check("E10 at most one search a step", (IO.match(/await searchWeb\(/g) ?? []).length === 1);
check("E11 every route checks who is signed in", [START, STEP, TEMPLATES].every((s) => /getServerSession\(authOptions\)/.test(s) && /status: 401/.test(s)));
check("E11b …and every query is for that user", (IO.match(/prisma\.partner(Run|Lead|Search)\.(findMany|findFirst|count|updateMany)\(\{[^]*?\}\)/g) ?? []).filter((q) => !/userId|runId: run\.id|id: run\.id/.test(q)).length === 0);
check("E12 the search keys stay on the server", [CARD, DMS].every((s) => !/process\.env|SERPER|SERPAPI/.test(s)) && /import type \{[^}]*\} from "@\/lib\/partner-io"/.test(CARD));
check("E13 the card shows searches used this run and this month", /this run, \{run\.monthSearches\} this month/.test(CARD));
check("E14 the pipeline is the only list: name, handle and type, and the step copies the DM", /columns: \["Name", "Handle", "Type"\]/.test(read("src/lib/pipeline.ts")) && /dm: fillTemplate\(dms\.first, l\)/.test(PIPELINE_IO) && !existsSync("src/app/(dashboard)/outbound/instagram/partners"));
check("E14b the two DMs can still be edited, and the biggest following comes first", /<DmTemplates templates=\{templates\} \/>/.test(PAGE) && /"First DM"/.test(DMS) && /"Follow-up"/.test(DMS) && /rank: networkRank\(null, l\.followers\),/.test(PIPELINE_IO));
check("E15 the Instagram pipeline reads only handed-over accounts", /prisma\.partnerLead\.findMany\(\{\s+where: \{\s+userId,\s+runId: \{ not: null \}/.test(PIPELINE_IO));

// ── F ───────────────────────────────────────────────────────────────────────
async function searchChecks(): Promise<void> {
  const real = { fetch: globalThis.fetch, serper: process.env.SERPER_API_KEY, serpapi: process.env.SERPAPI_API_KEY };
  let sent: { url: string; init: RequestInit }[] = [];
  /** Answer each request by its host. */
  const answer = (by: { serpapi?: [number, unknown]; serper?: [number, unknown] }): void => {
    sent = [];
    globalThis.fetch = (async (url: string | URL, init: RequestInit = {}) => {
      const to = String(url);
      sent.push({ url: to, init });
      const [status, body] = (to.includes("serpapi.com") ? by.serpapi : by.serper) ?? [500, {}];
      return new Response(JSON.stringify(body), { status });
    }) as typeof fetch;
  };
  const hosts = (): string[] => sent.map((s) => new URL(s.url).host);
  const row = (i: number) => ({ title: `Example ${i} (@example${i})${TAIL}`, link: `https://www.instagram.com/example${i}/`, snippet: "2,000 Followers - Marketing for roofers" });
  const want = (i: number) => ({ url: row(i).link, title: row(i).title, description: row(i).snippet });
  try {
    process.env.SERPAPI_API_KEY = "made-up-a";
    process.env.SERPER_API_KEY = "made-up-b";
    forgetSerpapiRest();
    answer({ serpapi: [200, { organic_results: [row(1), { ...row(2), rich_snippet: { top: { extensions: ["Tulsa", "Owner", "Example Co"] } } }] }] });
    eq("F1 SerpApi answers first, in the same shape", await searchWeb("site:instagram.com roofing marketing", 10), { ok: true, results: [want(1), { ...want(2), subtitle: "Tulsa · Owner · Example Co" }] });
    eq("F1b …and Serper is not asked", hosts(), ["serpapi.com"]);
    {
      const asked = new URL(sent[0].url).searchParams;
      eq("F1c it asks SerpApi for one page of Google", [asked.get("engine"), asked.get("q"), asked.get("num"), asked.get("start")], ["google", "site:instagram.com roofing marketing", "10", "0"]);
    }
    sent = [];
    await searchWeb("q", 10, 3);
    eq("F2 a later page starts further in", new URL(sent[0].url).searchParams.get("start"), "20");
    answer({ serpapi: [429, { error: "Your account has run out of searches." }], serper: [200, { organic: [row(1)] }] });
    eq("F3 with SerpApi's month used up, the same search goes to Serper", await searchWeb("q", 10, 2), { ok: true, results: [want(1)] });
    eq("F3b …on the same page", [hosts(), sent[1].init.body], [["serpapi.com", "google.serper.dev"], '{"q":"q","page":2}']);
    sent = [];
    await searchWeb("q", 10);
    eq("F3c and SerpApi is left alone after that", hosts(), ["google.serper.dev"]);
    forgetSerpapiRest();
    answer({ serpapi: [500, {}], serper: [200, { organic: [row(1)] }] });
    eq("F4 if SerpApi can't answer, Serper does", [await searchWeb("q", 10), hosts()], [{ ok: true, results: [want(1)] }, ["serpapi.com", "google.serper.dev"]]);
    answer({ serpapi: [200, { error: "Google hasn't returned any results for this query." }], serper: [200, { organic: [row(1)] }] });
    eq("F5 no results from SerpApi is an answer: Serper is not spent on it", [await searchWeb("q", 10), hosts()], [{ ok: true, results: [] }, ["serpapi.com"]]);
    delete process.env.SERPER_API_KEY;
    answer({ serpapi: [429, { error: "Your account has run out of searches." }] });
    eq("F6 SerpApi used up and no Serper key: out of credits", await searchWeb("q", 10), { ok: false, reason: "credits" });
    delete process.env.SERPAPI_API_KEY;
    process.env.SERPER_API_KEY = "made-up-b";
    forgetSerpapiRest();
    answer({ serper: [200, { organic: [row(1)] }] });
    eq("F7 with only a Serper key, Serper is used", [await searchWeb("q", 10), hosts()], [{ ok: true, results: [want(1)] }, ["google.serper.dev"]]);
    delete process.env.SERPER_API_KEY;
    answer({});
    eq("F8 no key, no search", [await searchWeb("q", 10), sent.length], [{ ok: false, reason: "unconfigured" }, 0]);
    check("F9 the three tools share the one search", [read("src/lib/linkedin-io.ts"), read("src/lib/broker-io.ts"), IO].every((s) => /\bsearchWeb\b[^;]*from "@\/lib\/serper"/.test(s)));
    check("F9b the keys are read on the server and never sent to the page", /process\.env\.SERPAPI_API_KEY/.test(read("src/lib/serper.ts")) && /process\.env\.SERPER_API_KEY/.test(read("src/lib/serper.ts")) && !/NEXT_PUBLIC/.test(read("src/lib/serper.ts")));
  } finally {
    globalThis.fetch = real.fetch;
    forgetSerpapiRest();
    for (const [k, v] of [["SERPER_API_KEY", real.serper], ["SERPAPI_API_KEY", real.serpapi]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

searchChecks().then(() => {
  console.log(`${passed} passed, ${failed.length} failed`);
  if (failed.length) {
    for (const f of failed) console.error(`  ✗ ${f}`);
    process.exit(1);
  }
});
