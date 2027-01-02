// Broker, proved offline: no network, no database, no keys.
// Every company, person and address below is made up.
//
// A  lanes, searches and the cap      B  the ICP filter
// C  finding a company's own website  D  reading their site
// E  email: published, found, guessed F  no repeats, nothing deleted, LinkedIn never fetched (source)
// G  who runs it: every other way the site or a Google result can say so
// H  saving credits: free checks first, every search kept, real profile shapes
// I  addresses from the free sources: their site, the finders, the mailbox
//    check, the freight filing; what a row may say, and what is exported
// K  Canada: never searched, never added, and never emailed if already there
// J  the messages: filled in for one company, the Gmail link, the two inboxes

import { existsSync, readFileSync } from "node:fs";
import { scanSiteWith } from "@/lib/lead-gen";
import { extractOwnersRegex } from "@/lib/owner-name";
import { CHANNELS, NO_EMAIL, actionFor, offLimits, type Mail, type Reach, type Via } from "@/lib/pipeline";
import { boxesOf, nextDoes, nextOf, replay, stageNow, type PastAction } from "@/lib/pipeline-boxes";
import { PER_INBOX, STARTING_MESSAGES, checkMessages, clickFor, emailTo, fillMessage, firstNameOf, gmailUrl, hintFor, inboxesOf, type Messages, type Recipient } from "@/lib/broker-messages";
import { FINDER_READS, REGISTRY, datagmaRead, finderSubject, getprospectRead, hunterRead, mcIn, nameParts, officerLeader, officerNames, prospeoRead, qevRead, registryAsk, registryPick, usdotIn } from "@/lib/broker-email";
import {
  BAND,
  CHECKER,
  CITIES,
  inCanada,
  isProvince,
  CSV_HEADERS,
  DEFAULT_TARGET,
  FINDERS,
  LANES,
  MAX_TARGET,
  STATUSES,
  addressMatch,
  addressPages,
  addressesIn,
  bandIn,
  clampTarget,
  companyFromResult,
  companyName,
  csvRows,
  emailFor,
  emailInResults,
  emailOpen,
  emailQuery,
  emailStanding,
  findQuery,
  foundedIn,
  formatOf,
  guessEmail,
  guessOrder,
  hookFor,
  isStatus,
  isTheirSite,
  introduced,
  jsonLdPeople,
  laneOf,
  laneShown,
  leaderAmong,
  leaderFromResults,
  leaderGuesses,
  leaderLinks,
  leaderQuery,
  leaderRank,
  learnedFormat,
  linesOf,
  linkedinCompanyUrl,
  findOwnerUrl,
  linkedinSearchUrl,
  mayFetch,
  localParts,
  nameKey,
  namesOn,
  nextFind,
  pageNames,
  peopleOn,
  placeIn,
  plainName,
  siteIsTheirs,
  sitesFromResults,
  type SitePage,
  saidLeaders,
  searchCap,
  shapeFormat,
  siteFacts,
  siteGuesses,
  siteQuery,
  sitemapLinks,
  skippedIndustry,
  stackOn,
  websiteFromResults,
  type CompanyHit,
  type EmailFacts,
  type Find,
} from "@/lib/broker";

let passed = 0;
const failed: string[] = [];
const check = (name: string, ok: boolean, detail = ""): void => {
  if (ok) passed++;
  else failed.push(`${name}${detail ? ` — ${detail}` : ""}`);
};
const eq = (name: string, got: unknown, want: unknown): void =>
  check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const msp = laneOf("msp")!;
const freight = laneOf("freight")!;
const WRAP = "https://www.google.com/goto?url=CAESmadeup&gsessionid=madeup";
const SNIP = "51-200 employees. Headquarters: Tulsa, Oklahoma. Type: Privately Held. Founded: 2009. Specialties: Managed IT Services, Help Desk, and Cloud ...";
const result = (title: string, description = SNIP, url = WRAP) => ({ url, title, description });
const kept = (r: ReturnType<typeof result>): CompanyHit | null => {
  const hit = companyFromResult(r);
  return hit && "company" in hit ? hit.company : null;
};
const dropped = (r: ReturnType<typeof result>): string | null => {
  const hit = companyFromResult(r);
  return hit && "drop" in hit ? hit.drop : null;
};

// ── A ───────────────────────────────────────────────────────────────────────
eq("A1 two lanes", LANES.map((l) => [l.id, l.label]), [["msp", "IT services"], ["freight", "Freight & 3PL"]]);
eq("A2 the search asks Google for LinkedIn company pages of the right size", findQuery(msp, { locality: "Dallas, TX", variant: 0 }), 'site:linkedin.com/company "managed IT services" Dallas Texas "51-200 employees"');
eq("A2b freight", findQuery(freight, { locality: "Dallas, TX", variant: 0 }), 'site:linkedin.com/company "freight broker" Dallas Texas "51-200 employees"');
check("A2c the 3PL wording is one of freight's", freight.terms.some((t) => /3PL/.test(t)));
const walk = (lane: typeof msp): Find[] => {
  const done: Find[] = [];
  for (let f = nextFind(lane, done); f && done.length < 1e4; f = nextFind(lane, done)) done.push(f);
  return done;
};
for (const lane of LANES) {
  const all = walk(lane);
  eq(`A3 ${lane.id}: every city gets every wording once, then it stops`, [all.length, new Set(all.map((f) => findQuery(lane, f))).size], [CITIES.length * lane.terms.length, CITIES.length * lane.terms.length]);
  eq(`A3b ${lane.id}: one wording across every city before the next`, all.slice(0, CITIES.length).every((f) => f.variant === 0), true);
}
eq("A4 a search already done is never picked again", nextFind(msp, [{ locality: CITIES[0], variant: 0 }]), { locality: CITIES[1], variant: 0 });
check("A5 only US cities, none twice", new Set(CITIES).size === CITIES.length && CITIES.every((c) => /^[A-Z][A-Za-z. ]+, [A-Z]{2}$/.test(c) && !isProvince(c.slice(-2))));
eq("A6 the default is 40, the most is 100", [DEFAULT_TARGET, MAX_TARGET, clampTarget("0"), clampTarget("250"), clampTarget("abc"), clampTarget(12.9)], [40, 100, 1, 100, 40, 12]);
eq("A7 a run's searches are capped: four per company asked for, plus ten", [searchCap(5), searchCap(40), searchCap(1000)], [30, 170, 410]);
eq("A8 the statuses are the Broker pipeline's stages, in order", STATUSES.map((s) => s.label), ["New", "Request sent", "Connected", "Messaged", "Replied", "Call booked", "Applied", "Closed", "Not interested"]);
check("A9 only those are statuses", isStatus("booked") && isStatus("request") && !isStatus("call_booked") && !isStatus("won") && !isStatus(null));

// ── B ───────────────────────────────────────────────────────────────────────
eq("B1 a company page becomes a company", kept(result("Example IT Group | LinkedIn")), {
  nameKey: "exampleitgroup",
  name: "Example IT Group",
  band: "51-200",
  city: "Tulsa",
  state: "OK",
  country: "US",
  founded: 2009,
  industry: null,
  linkedinUrl: null,
  snippet: `Example IT Group | LinkedIn — ${SNIP}`,
});
eq("B2 its address, when Google gives it straight", kept(result("Example IT Group", SNIP, "https://ca.linkedin.com/company/Example-IT-Group/"))?.linkedinUrl, "https://www.linkedin.com/company/example-it-group");
for (const [band, text] of [
  ["11-50", "11-50 employees. Headquarters: Tulsa, Oklahoma."],
  ["201-500", "201-500 employees. Headquarters: Tulsa, Oklahoma."],
  ["501-1000", "501-1,000 employees. Headquarters: Tulsa, Oklahoma."],
  ["10001+", "10,001+ employees. Headquarters: Tulsa, Oklahoma."],
] as const) {
  eq(`B3 ${band} is read`, bandIn(text), band);
  eq(`B3b and left out: only ${BAND} is kept`, dropped(result("Example IT Group", text)), "size");
}
eq("B3c no size shown is left out too", dropped(result("Example IT Group", "Example IT Group is a managed services provider in Tulsa, Oklahoma.")), "size");
for (const [hq, want] of [
  ["Tulsa, Oklahoma", { city: "Tulsa", state: "OK", country: "US" }],
  ["New Brighton, MN", { city: "New Brighton", state: "MN", country: "US" }],
  ["St. Louis, Missouri", { city: "St. Louis", state: "MO", country: "US" }],
  ["Washington, District of Columbia", { city: "Washington", state: "DC", country: "US" }],
  ["Toronto, Ontario", { city: "Toronto", state: "ON", country: "CA" }],
  ["Calgary, AB", { city: "Calgary", state: "AB", country: "CA" }],
  ["United States, USA", { city: null, state: null, country: "US" }],
] as const)
  eq(`B4 headquarters "${hq}"`, placeIn(`51-200 employees. Headquarters: ${hq}. Type: Privately Held. Founded: 2009.`), want);
eq("B4b however the snippet carries on", placeIn("Headquarters: Tulsa, Oklahoma ..."), { city: "Tulsa", state: "OK", country: "US" });
for (const hq of ["London, England", "Bengaluru, Karnataka", "Monterrey, Nuevo León", "Sydney, NSW"])
  eq(`B5 "${hq}" is outside the US and Canada`, dropped(result("Example IT Group", `51-200 employees. Headquarters: ${hq}. Type: Privately Held.`)), "place");
eq("B5b no headquarters shown is left out, not assumed", dropped(result("Example IT Group", "Example IT Group is a managed IT provider. ... 51-200 employees.")), "place");
eq("B6 founded after 2021 is left out", dropped(result("Example IT Group", SNIP.replace("2009", "2022"))), "tooNew");
eq("B6b founded in 2021 is kept", kept(result("Example IT Group", SNIP.replace("2009", "2021")))?.founded, 2021);
eq("B6c no year shown: kept, and the year stays blank", [kept(result("Example IT Group", SNIP.replace(" Founded: 2009.", "")))?.founded, foundedIn("Founded in a garage")], [null, null]);
for (const [name, industry, want] of [
  ["Example Health IT", null, "healthcare"],
  ["Example Medical Systems", null, "healthcare"],
  ["Example Group", "Hospitals and Health Care", "healthcare"],
  ["Example Financial Technology", null, "financial services"],
  ["Example Group", "Banking", "financial services"],
  ["Example Insurance Services", null, "insurance"],
  ["Example Group", "Law Practice", "legal"],
  ["Example Legal Tech", null, "legal"],
  ["Example Marketing", null, "advertising and marketing"],
  ["Example Group", "Advertising Services", "advertising and marketing"],
  ["Example Federal Solutions", null, "government services"],
  ["Example Group", "Government Administration", "government services"],
] as const)
  eq(`B7 skip: ${name}${industry ? ` (${industry})` : ""}`, skippedIndustry(name, industry), want);
eq("B7b and it is left out with the reason", dropped(result("Example Health IT")), "skip:healthcare");
eq("B7c the stated industry is read when Google shows it", dropped(result("Example Group", `Industry: Insurance. Company size: ${SNIP}`)), "skip:insurance");
check("B7d a company that SERVES hospitals is still an IT company", kept(result("Example IT Group", SNIP.replace("Help Desk", "Healthcare IT, Legal IT, Banking"))) !== null);
for (const name of ["Example IT Group", "Example Freight Lines", "Riverbank Logistics", "Capital City Carriers"]) eq(`B7e "${name}" is not on the skip list`, skippedIndustry(name, null), null);
eq("B9 not a company page: nothing", [
  companyFromResult(result("Jo Example - CEO - Example IT Group", SNIP, "https://www.linkedin.com/in/jo-example")),
  companyFromResult(result("Example IT Group hiring Technician", SNIP, "https://www.linkedin.com/jobs/view/123")),
  companyFromResult(result("Example IT Group", SNIP, "https://www.linkedin.com/company/example-it-group/jobs")),
  companyFromResult(result("Example IT Group", SNIP, "https://example-directory.com/example-it-group")),
], [null, null, null, null]);
eq("B10 names", ["Example IT Group | LinkedIn", "Example IT Group | Managed IT & Security", "Example IT Group - Managed IT", "Example IT Group | 领英", "Example Very Long Company Na...", "Example IT Group on LinkedIn: we are hiring"].map(companyName), [
  "Example IT Group", "Example IT Group", "Example IT Group", "Example IT Group", null, null,
]);
eq("B11 one company, one key, however it is written", [nameKey("Example IT Group, Inc."), nameKey("EXAMPLE IT GROUP"), nameKey("The Example I.T. Group LLC"), nameKey("K&L Example Freight")], [
  "exampleitgroup", "exampleitgroup", "exampleitgroup", "kandlexamplefreight",
]);
check("B12 the lane shows in what Google printed", laneShown(msp, kept(result("Example IT Group"))!) && laneShown(freight, kept(result("Example Carriers", SNIP.replace(/Managed IT Services, Help Desk, and Cloud/, "Full Truckload, LTL, Intermodal")))!));
check("B12b and doesn't when it isn't there", !laneShown(freight, kept(result("Example Group", "51-200 employees. Headquarters: Tulsa, Oklahoma. Type: Privately Held."))!));

// ── C ───────────────────────────────────────────────────────────────────────
const co = { name: "Example IT Group, Inc.", nameKey: nameKey("Example IT Group, Inc."), city: "Tulsa", state: "OK" };
eq("C1 the website search", siteQuery(co), '"Example IT Group, Inc." Tulsa Oklahoma');
eq("C1b without a city", siteQuery({ ...co, city: null, state: null }), '"Example IT Group, Inc."');
const SERP = [
  { url: "https://www.example-directory.com/c/example-it-group", title: "Example IT Group - Overview", description: "Example IT Group, Tulsa." },
  { url: "https://www.zoominfo.com/c/example-it-group/1", title: "Example IT Group - Overview, News", description: "Website. www.exampleitgroup.com" },
  { url: "https://exampleitgroup.com/contact/", title: "Contact Us", description: "Example IT Group, Tulsa, Oklahoma." },
  { url: "https://www.linkedin.com/company/example-it-group", title: "Example IT Group, Inc.", description: "Example IT Group, Inc. IT Services and IT Consulting. Tulsa, Oklahoma 1,350 followers. Simple IT." },
  { url: "https://www.facebook.com/exampleitgroup", title: "Example IT Group", description: "" },
];
eq("C2 their own site, with the LinkedIn page and industry Google showed beside it", websiteFromResults(SERP, co), {
  website: "https://exampleitgroup.com/",
  how: "address",
  linkedinUrl: "https://www.linkedin.com/company/example-it-group",
  industry: "IT Services and IT Consulting",
});
eq("C3 only directories and social pages: no website, never a guess", websiteFromResults([SERP[0], SERP[1], SERP[3], SERP[4]], co)?.website, undefined);
check("C4 LinkedIn is never the website", websiteFromResults([{ url: "https://www.linkedin.com/company/exampleitgroup", title: "Example IT Group, Inc.", description: "" }], co) === null);
for (const [host, name, want] of [
  ["exampleitgroup.com", "Example IT Group, Inc.", "address"],
  ["example-it.net", "Example IT Group", "address"],
  ["exampleit.com", "Example IT", "address"],
  ["getexampleit.com", "Example IT", "address"],
  ["examplefreightinc.com", "Example Freight Inc", "address"],
  ["eig.com", "Example Industrial Group", "initials"],
  ["othercompany.com", "Example IT Group", null],
  ["exam.com", "Example IT Group", null],
  ["ei.com", "Example IT", null],
] as const)
  eq(`C5 ${host} for ${name}`, addressMatch(host, name), want);
const initials = { name: "Example Industrial Group", nameKey: nameKey("Example Industrial Group") };
eq("C6 initials alone need two results", [
  websiteFromResults([{ url: "https://eig.com/", title: "EIG", description: "" }], initials)?.website,
  websiteFromResults([{ url: "https://eig.com/", title: "EIG", description: "" }, { url: "https://www.eig.com/about", title: "About", description: "" }], initials)?.website,
], [undefined, "https://eig.com/"]);
check("C7 the page has to name the company", pageNames("Welcome to Example IT Group. We keep Tulsa working.", "Example IT Group, Inc.") && pageNames("Welcome to ExampleIT Group", "Example IT Group") && !pageNames("Welcome to Other Company. We keep Tulsa working.", "Example IT Group, Inc."));

// ── D ───────────────────────────────────────────────────────────────────────
const TEAM = `<html><head><title>Team</title><script>var ceo = "Not A Person";</script></head><body>
<h2>Our Leadership Team</h2>
<div class="card"><h3>Jo Example</h3><p>Founder &amp; CEO</p><a href="#">LinkedIn</a></div>
<div class="card"><h3>SAM SAMPLE, MBA</h3><p>Chief Technology Officer</p><a href="#">LinkedIn</a></div>
<div class="card"><h3>Pat Placeholder</h3><p>President of Sales</p></div>
<div class="card"><h3>Lee Lorem</h3><p>Vice President</p></div>
<p>Riley Reader, Service Manager</p>
<blockquote>They fixed everything in a day.</blockquote><p>Casey Customer</p><p>CEO</p><p>Other Widgets Inc</p>
<p>Morgan Mention, CEO, Other Widgets</p>
<script src="https://js.hs-scripts.com/123.js"></script>
<p>We run our service desk on ConnectWise and talk on Microsoft Teams.</p>
</body></html>`;
const teamPage = { url: "https://exampleitgroup.com/our-team/", html: TEAM, text: "" };
const people = peopleOn(teamPage);
eq("D1 everyone the page names with a title", people.map((p) => `${p.name} / ${p.title}`), [
  "Jo Example / Founder & CEO",
  "Sam Sample / Chief Technology Officer",
  "Pat Placeholder / President of Sales",
  "Lee Lorem / Vice President",
  "Riley Reader / Service Manager",
  "Morgan Mention / CEO, Other Widgets",
]);
check("D1b the customer quoted on the page (name, title, then THEIR company) is not staff", !people.some((p) => p.name === "Casey Customer"));
const praise = (html: string): string[] => peopleOn({ url: "u", html, text: "" }).map((p) => p.name);
eq("D1c nor is one whose praise is right above their name, or right under their title", [
  praise("<p>“They support our future needs.”</p><h4>Casey Customer</h4><p>President &amp; CEO</p><p>Example Improvement District</p>"),
  praise("<h4>Casey Customer</h4><p>Owner</p><p>“We used them on a complicated network.”</p>"),
  praise("<p>“They fixed it in a day.”</p><p>Casey Customer, CEO</p>"),
  praise("<h2>Our team</h2><h4>Jo Example</h4><p>CEO</p><p>Jo has 20 years in IT.</p>"),
], [[], [], [], ["Jo Example"]]);
eq("D2 the decision maker, their title, and the page that says so", leaderAmong(people, "Example IT Group"), { name: "Jo Example", title: "Founder & CEO", url: teamPage.url });
check("D2b script text is never read as a line", !linesOf(TEAM).some((l) => /Not A Person/.test(l)));
for (const [title, want] of [
  ["CEO", 1], ["Chief Executive Officer", 1], ["President & CEO", 1], ["Founder and CEO", 1], ["Co-Founder", 2], ["Owner", 3], ["Owner/Operator", 3],
  ["President", 4], ["Chief Operating Officer", 5], ["COO", 5], ["CEO, Example IT Group", 1],
  ["Vice President", null], ["VP of Sales", null], ["President of Sales", null], ["CEO, Other Widgets", null], ["Assistant to the CEO", null],
  ["Chief Technology Officer", null], ["Former CEO", null], ["Meet the Founder", null],
] as const)
  eq(`D3 "${title}"`, leaderRank(title, "Example IT Group"), want);
const at = (name: string, title: string) => ({ name, title, url: teamPage.url });
eq("D4 the CEO beats a founder, a founder beats the President", [
  leaderAmong([at("A Founder", "Founder"), at("B Ceo", "CEO"), at("C Pres", "President")], "X")?.name,
  leaderAmong([at("C Pres", "President"), at("A Founder", "Founder")], "X")?.name,
  leaderAmong([at("D Coo", "COO"), at("C Pres", "President")], "X")?.name,
  leaderAmong([at("D Coo", "COO")], "X")?.name,
], ["B Ceo", "A Founder", "C Pres", "D Coo"]);
eq("D5 two different CEOs: no name rather than a wrong one", leaderAmong([at("B Ceo", "CEO"), at("E Other", "CEO")], "X"), null);
eq("D5b the same CEO twice is one CEO; co-founders give the first", [
  leaderAmong([at("B Ceo", "CEO"), at("B Ceo", "Chief Executive Officer")], "X")?.name,
  leaderAmong([at("F One", "Co-Founder"), at("G Two", "Co-Founder")], "X")?.name,
], ["B Ceo", "F One"]);
eq("D6 a block that opens with the title", peopleOn({ url: "u", html: "<p>Welcome.</p><h4>Chief Executive Officer</h4><h3>Jo Example</h3><p>Jo started the company in a spare room.</p>", text: "" }).map((p) => `${p.name} / ${p.title}`), ["Jo Example / Chief Executive Officer"]);
eq("D7 tools the site loads or names, each with its page", stackOn([teamPage]), [
  { name: "Microsoft Teams", url: teamPage.url },
  { name: "HubSpot", url: teamPage.url },
  { name: "ConnectWise", url: teamPage.url },
]);
check("D7b ordinary words are not tools", stackOn([{ url: "u", html: "<p>We pick up the slack so your teams can focus. Email us any time.</p>", text: "" }]).length === 0);
const HOME = `<a href="/our-team/">Team</a><a href="/services/server-management/">Server management</a><a href="/about/leadership">Leadership</a><a href="https://www.linkedin.com/company/example-it-group">LinkedIn</a><a href="/company">Company</a><a href="/blog/meet-our-new-team-member">Blog</a>`;
eq("D8 leadership pages, not service pages, never another site", leaderLinks(HOME, "https://exampleitgroup.com/", ["https://exampleitgroup.com/"]), [
  "https://exampleitgroup.com/our-team/",
  "https://exampleitgroup.com/about/leadership",
  "https://exampleitgroup.com/company",
]);
eq("D8b a page already read is not read again", leaderLinks(HOME, "https://exampleitgroup.com/", ["https://exampleitgroup.com/our-team"]), ["https://exampleitgroup.com/about/leadership", "https://exampleitgroup.com/company"]);
const homePage = { url: "https://exampleitgroup.com/", html: `<h1>Example IT Group</h1><p>Managed IT services for Tulsa.</p><p>Quinn Quoted</p><p>CEO</p>`, text: "Example IT Group Managed IT services for Tulsa." };
const facts = siteFacts([homePage, teamPage], { name: "Example IT Group, Inc." }, msp);
eq("D9 a site, read", [facts.named, facts.laneShown, facts.leader?.name, facts.pages.length, facts.stack.length], [true, true, "Jo Example", 2, 3]);
check("D9b the team page outranks the home page, where customers are quoted", facts.leader?.url === teamPage.url);
eq("D9c a site that didn't load says nothing", siteFacts([{ url: "u", html: "", text: "" }], { name: "Example IT Group" }, msp), { pages: [], named: false, laneShown: false, leader: null, staff: [], stack: [] });
check("D9d another lane's site doesn't show this lane", !siteFacts([{ url: "u", html: "<p>We sell garden furniture.</p>", text: "" }], { name: "X" }, freight).laneShown);

// ── E ───────────────────────────────────────────────────────────────────────
const D = "exampleitgroup.com";
const pub = (email: string, url = `https://${D}/contact/`) => ({ email, url });
for (const local of ["jo.example", "jexample", "jo", "joexample", "j.example", "joe", "jo_example", "example"])
  eq(`E1 ${local}@ is Jo Example's`, emailFor("Jo Example", D, [pub("info@" + D), pub(`${local}@${D}`)])?.email, `${local}@${D}`);
eq("E2 a published address comes with the page it is on", emailFor("Jo Example", D, [pub(`jo.example@${D}`, `https://${D}/our-team/`)]), { email: `jo.example@${D}`, url: `https://${D}/our-team/` });
eq("E3 info@, a colleague's, or another company's address is not theirs", [
  emailFor("Jo Example", D, [pub(`info@${D}`), pub(`sales@${D}`)]),
  emailFor("Jo Example", D, [pub(`sam.sample@${D}`)]),
  emailFor("Jo Example", D, [pub("jo.example@othercompany.com")]),
  emailFor("Jo Example", D, [pub(`jo.example@mail.${D}.evil.com`)]),
], [null, null, null, null]);
{
  // The site names a coworker with the same first name.
  const MIKE = `mike@${D}`;
  const THERE = ["Mike Reed", "Mike Jones", "Mary Reed"];
  const site = (...locals: string[]) => locals.map((l) => pub(`${l}@${D}`));
  const owns = (who: string, people: string[], ...locals: string[]) => emailFor(who, D, site(...locals), people)?.email ?? null;
  eq("E8 an address that fits a coworker as well is not the owner's", ["mike", "reed", "mreed", "miker"].map((l) => owns("Mike Reed", THERE, l)), [null, null, null, `miker@${D}`]);
  eq("E8b …their whole name is, and comes before a short one", [owns("Mike Reed", THERE, "mike", "mike.reed"), owns("Jo Example", [], "jo", "jexample", "jo.example"), owns("Jo Example", [], "jo", "jexample")], [`mike.reed@${D}`, `jo.example@${D}`, `jexample@${D}`]);
  eq("E8c the owner written another way is still the owner", ["Mike J. Reed", "Michael Reed Jr.", "Dr. Mike Reed", "Mike Reed CCNP", "M. Reed"].map((who) => owns("Mike Reed", [who], "mreed")).concat(owns("James Reed", ["Jim Reed"], "reed"), owns("Dan Reed", ["Daniel Reed"], "dreed"), owns("Teddy Reed", ["Theodore Reed"], "treed")), [...Array.from({ length: 5 }, () => `mreed@${D}`), `reed@${D}`, `dreed@${D}`, `treed@${D}`]);
  eq("E8d …a relative is not, and with nobody else there it is theirs, as before", [owns("Mark Reed", ["Mark Reed", "Mary Reed"], "mreed"), owns("Dan Reed", ["Dave Reed"], "dreed"), owns("Mike Reed", ["Mike Reed", "Sam Sample"], "mike")], [null, null, MIKE]);
  eq("E8e a guess is never an address that could be the coworker's, printed on the site or not", [guessEmail("Mike Reed", D, site("mike"), [{ name: "Mike Jones" }], ["Mike Jones"])?.email, guessOrder("Mike Reed", D, "first", ["Mike Jones"]), guessOrder("Mike Reed", D, null, THERE), guessOrder("Mike Reed", D, null)], [`mike.reed@${D}`, [`mreed@${D}`, `mike.reed@${D}`], [`mike.reed@${D}`], [MIKE, `mreed@${D}`, `mike.reed@${D}`]]);
  {
    const home = { url: "h", html: "<p>They fixed our network in a day.</p><p>Pat Customer</p><p>Office Manager</p>", text: "" };
    const team = { url: "t", html: `<h3>Mike Jones</h3><p>Service Manager</p><p>Kim Sample</p><p>${MIKE}</p><p>Ask Mike</p><p>x@${D}</p><p>Lee Nobody</p><p>Words.</p><p>More words.</p>`, text: "" };
    eq("E8f who works there: a name with a title, or right above an address. Never the customers on the home page", [namesOn([home, team]), namesOn([home])], [["Mike Jones", "Kim Sample"], ["Pat Customer"]]);
  }
  const row = (name: string) => [localParts(name)["first.last"], nameParts(name)?.full ?? null, emailQuery(name, D)];
  eq("E9 Jr., III and MBA are never part of an address", ["Jo Example Jr.", "Jo Example, Jr", "Jo Q. Example III", "Jo Example MBA", "Jo Example, CPA, CISSP", "Dr. Jo Example Sr., MBA", "Jo Example V", "Jo Example M.B.A.", "Jo Example C.P.A., CSCP"].map(row), Array.from({ length: 9 }, () => ["jo.example", "Jo Example", `"Jo Example" "@${D}"`]));
  eq("E9b a short last name stays, and a first name alone is no address", [localParts("Jo Pe")["first.last"], localParts("Jo Jr.")["first.last"], nameParts("Jo Jr.")], ["jo.pe", undefined, null]);
  eq("E9c who a filing names, without the titles", officerNames(["MIKE REED PRESIDENT", "MIKE JONES, VP", "ACME"]), ["Mike Reed", "Mike Jones"]);
}
eq("E4 the email search", [emailQuery("Jo Example", D), emailQuery("Jo Q. Example", D)], [`"Jo Example" "@${D}"`, `"Jo Example" "@${D}"`]);
const hit = (description: string, url = "https://example-news.com/story") => ({ url, title: "Example IT Group names new lead", description });
eq("E5 an address Google actually prints, with the page that shows it", emailInResults([hit("No address here."), hit(`Contact Jo Example at jexample@${D} for details.`)], "Jo Example", D), {
  email: `jexample@${D}`,
  url: "https://example-news.com/story",
});
eq("E6 nothing printed, a masked one, a colleague's, another domain: no email", [
  emailInResults([hit("Jo Example is the CEO of Example IT Group.")], "Jo Example", D),
  emailInResults([hit(`Jo Example's email: j****@${D}`)], "Jo Example", D),
  emailInResults([hit(`Reach Sam Sample at sam.sample@${D}`)], "Jo Example", D),
  emailInResults([hit("Jo Example jo.example@othercompany.com")], "Jo Example", D),
], [null, null, null, null]);
eq("E7 a guess copies a colleague's published format", guessEmail("Jo Example", D, [pub(`info@${D}`), pub(`ssample@${D}`)], [{ name: "Sam Sample" }]), {
  email: `jexample@${D}`,
  why: `same format as ssample@${D}`,
});
eq("E7b with nothing to copy it is the usual format, and says it wasn't checked", guessEmail("Jo Example", D, [pub(`info@${D}`)], []), {
  email: `jo.example@${D}`,
  why: "the most common format, not checked",
});
eq("E7c no name, no guess", [guessEmail("Jo", D, [], []), formatOf(`jo.example@${D}`, "Jo")], [null, null]);
const row = { email: null, emailSource: null, emailKind: null, emailCheck: null, emailCheckBy: null, emailGuess: null, emailGuessWhy: null, leaderName: "Jo Example", leaderTitle: "Founder & CEO", name: "Example IT Group", website: `https://${D}/`, city: "Tulsa", state: "OK", lane: "msp", hook: "h", status: "new" };
const guessOnly = { ...row, emailGuess: `jo.example@${D}`, emailGuessWhy: "the most common format, not checked" };
eq("E8 a guess never leaves in the CSV", csvRows([guessOnly]), []);
eq("E8b a published address does, with its source", csvRows([{ ...guessOnly, email: `jo.example@${D}`, emailSource: `https://${D}/our-team/` }]), [
  [`jo.example@${D}`, "Jo", "Example", "Founder & CEO", "Example IT Group", `https://${D}/`, "Tulsa", "OK", "IT services", "h", `https://${D}/our-team/`, "New"],
]);
eq("E8c an address without a source doesn't either", csvRows([{ ...row, email: `jo.example@${D}` }]), []);
check("E8d the CSV has a source column and no guess column", CSV_HEADERS.includes("Email Source") && !CSV_HEADERS.some((h) => /guess/i.test(h)));
eq("E9 the hook is built from the row and nothing else", [
  hookFor({ band: "51-200", city: "Tulsa", state: "OK", founded: 2009, stack: [{ name: "ConnectWise", url: "u" }, { name: "HubSpot", url: "u" }] }),
  hookFor({ band: "51-200", city: null, state: null, founded: null, stack: [] }),
  hookFor({ band: "51-200", city: "Tulsa", state: "OK", founded: null, stack: [{ name: "Slack", url: "u" }] }),
], ["Founded 2009 in Tulsa, OK. 51-200 people. Their site shows ConnectWise and HubSpot.", "51-200 people.", "Based in Tulsa, OK. 51-200 people. Their site shows Slack."]);
eq("E10 the LinkedIn link is a people search, built the way the lead lists build it", linkedinSearchUrl("Jo Example", "Example IT Group"), "https://www.linkedin.com/search/results/people/?keywords=Jo%20Example%20Example%20IT%20Group");
eq("E10b with no owner it is everyone at the company, on its own page", ["https://www.linkedin.com/company/example-it", "https://www.linkedin.com/company/example-it/", "https://ca.linkedin.com/company/Example-IT/about/"].map((linkedinUrl) => findOwnerUrl({ name: "Example IT", linkedinUrl })), Array(3).fill("https://www.linkedin.com/company/example-it/people/"));
eq("E10c …or a search for the usual titles when its page isn't known, or isn't one", [null, "", "https://example.com/company/x", "not a url"].map((linkedinUrl) => decodeURIComponent(findOwnerUrl({ name: "R & D IT", linkedinUrl }))), Array(4).fill("https://www.linkedin.com/search/results/people/?keywords=R & D IT (Owner OR CEO OR Founder OR President)"));

// ── G ───────────────────────────────────────────────────────────────────────
const IT = { name: "Example IT Group, Inc.", city: "Tulsa", state: "OK" };
const PROFILE = "https://www.linkedin.com/in/jo-example-123";
const li = (title: string, description = "", url = PROFILE, subtitle?: string) => ({ url, title, description, ...(subtitle ? { subtitle } : {}) });
eq("G1 names as people write them", [plainName("Example IT Group, Inc."), plainName('Example Technical Services "ETS"'), plainName("Example Freight LLC"), plainName("Example & Co")], [
  "Example IT Group", "Example Technical Services", "Example Freight", "Example & Co",
]);
eq("G1b a name with invisible characters is cleaned before it is searched", [companyName("Example\u200B IT\u200B Group | LinkedIn"), siteQuery({ name: 'Example Technical Services "ETS"', city: "Tulsa", state: "OK" })], [
  "Example IT Group",
  '"Example Technical Services" Tulsa Oklahoma',
]);
eq("G2 the search for who runs it reads LinkedIn profiles off Google", leaderQuery(IT), 'site:linkedin.com/in "Example IT Group" CEO OR founder OR owner OR president');
for (const [what, r, title] of [
  ["a headline", li("Jo Example - CEO at Example IT Group | LinkedIn", "Experience: Example IT Group · Location: Tulsa · 500+ connections on LinkedIn."), "CEO"],
  ["the first line under it", li("Jo Example - Example IT Group | LinkedIn", "Founder & CEO at Example IT Group · Experience: Example IT Group · Location: Tulsa"), "Founder & CEO"],
  ["title, then company", li("Jo Example - Chief Executive Officer - Example IT Group | LinkedIn"), "Chief Executive Officer"],
  ["one part of a long headline", li("Jo Example - Keeping Tulsa online | Owner @ Example IT Group | Dad | LinkedIn"), "Owner"],
  ["Google's own line for the profile", li("Jo Example - Keeping Tulsa online | LinkedIn", "", PROFILE, "Tulsa, Oklahoma, United States · President · Example IT Group"), "President"],
  ["a bare title beside where they work", li("Jo Example - CEO | LinkedIn", "Experience: Example IT Group · Education: Example University · Location: Tulsa"), "CEO"],
] as const)
  eq(`G3 a profile that says it in ${what}`, leaderFromResults([r], IT), { name: "Jo Example", title, url: PROFILE });
for (const [what, r] of [
  ["a vice president", li("Sam Sample - Vice President of Sales at Example IT Group | LinkedIn")],
  ["the CEO of another company", li("Pat Placeholder - CEO at Other Widgets | LinkedIn", "Experience: Other Widgets")],
  ["a former CEO", li("Lee Lorem - Former CEO at Example IT Group | LinkedIn")],
  ["an engineer who works there", li("Riley Reader - Network Engineer at Example IT Group | LinkedIn", "Reports to the CEO.")],
  ["the company's own page", li("Example IT Group - CEO at Example IT Group", "", "https://www.linkedin.com/company/example-it-group")],
  ["a post", li("Jo Example - CEO at Example IT Group", "", "https://www.linkedin.com/posts/jo-example_hiring")],
  ["a profile outside the US and Canada", li("Jo Example - CEO at Example IT Group | LinkedIn", "", "https://uk.linkedin.com/in/jo-example")],
] as const)
  eq(`G4 not ${what}`, leaderFromResults([r], IT), null);
eq("G5 the CEO beats the President; two different CEOs give nobody", [
  leaderFromResults([li("Sam Sample - President at Example IT Group", "", "https://www.linkedin.com/in/sam"), li("Jo Example - CEO at Example IT Group")], IT)?.name,
  leaderFromResults([li("Sam Sample - CEO at Example IT Group", "", "https://www.linkedin.com/in/sam"), li("Jo Example - CEO at Example IT Group")], IT),
], ["Jo Example", null]);
const ONE = { name: "Exampletek", city: "Tulsa", state: "OK" };
eq("G6 a one-word company name has to be placed too", [
  leaderFromResults([li("Jo Example - CEO at Exampletek | LinkedIn", "Experience: Exampletek · Location: Leeds")], ONE),
  leaderFromResults([li("Jo Example - CEO at Exampletek | LinkedIn", "Experience: Exampletek · Location: Tulsa")], ONE)?.name,
  leaderFromResults([li("Jo Example - CEO at Exampletek | LinkedIn", "Experience: Exampletek · Location: Greater Tulsa Area, Oklahoma")], { ...ONE, city: null })?.name,
], [null, "Jo Example", "Jo Example"]);
const CA_IT = { name: "Example IT", city: "Los Angeles", state: "CA" };
const works = (place: string, title: string, company: string) => li(`Jo Example - ${title} at ${company}`, "", PROFILE, `${place}, United States · ${title} · ${company}`);
eq("G6b so does a name with one telling word: a namesake two states away is not them", [
  leaderFromResults([works("Melbourne, Florida", "CEO", "Example IT Compliance Services")], CA_IT),
  leaderFromResults([works("Melbourne, Florida", "CEO", "Example IT")], CA_IT),
  leaderFromResults([works("Culver City, California", "CEO", "Example IT")], CA_IT)?.name,
  leaderFromResults([li("Jo Example - CEO at Example IT", "Experience: Example IT · Location: San Francisco Bay Area")], CA_IT)?.name,
  leaderFromResults([li("Jo Example - CEO at Example IT", "Experience: Example IT · Location: Greater Dallas Area")], { ...CA_IT, city: "Plano", state: "TX" })?.name,
], [null, null, "Jo Example", "Jo Example", "Jo Example"]);
const LONG = { name: "Example Network Consulting", city: "Buffalo", state: "NY" };
eq("G6c a full three-word name passes when no state is shown, not when another one is", [
  leaderFromResults([li("Jo Example - CEO at Example Network Consulting")], LONG)?.name,
  leaderFromResults([works("Tampa, Florida", "CEO", "Example Network Consulting")], LONG),
], ["Jo Example", null]);
eq("G6d a longer name than theirs is another company, unless the person is near", [
  leaderFromResults([works("Tampa, Florida", "CEO", "Example Harbor Compliance")], { name: "Example Harbor", city: "Tulsa", state: "OK" }),
  leaderFromResults([works("Tampa, Florida", "CEO", "Example Harbor Solutions")], { name: "Example Harbor", city: "Tulsa", state: "OK" })?.name,
], [null, "Jo Example"]);
eq("G7 a directory page in the same shape, with that page as the source", leaderFromResults([{ url: "https://www.example-directory.com/p/jo-example", title: "Jo Example - CEO - Example IT Group | ZoomInfo", description: "" }], IT), {
  name: "Jo Example",
  title: "CEO",
  url: "https://www.example-directory.com/p/jo-example",
});
eq("G7b a result that says it in a sentence", [
  leaderFromResults([{ url: "https://example-news.com/a", title: "Tulsa firm grows", description: "Example IT Group CEO Jo Example said the company will hire ten more." }], IT)?.name,
  leaderFromResults([{ url: "https://example-news.com/b", title: "Tulsa firm grows", description: "Jo Example, founder and CEO of Example IT Group, said the company will hire." }], IT)?.title,
  leaderFromResults([{ url: "https://example-news.com/c", title: "Tulsa firm grows", description: "Other Widgets CEO Pat Placeholder toured Example IT Group last week." }], IT),
  leaderFromResults([{ url: "https://example-news.com/d", title: "About us", description: "Our CEO, Pat Placeholder, welcomes Example IT Group as a customer." }], IT),
], ["Jo Example", "Founder and CEO", null, null]);
const said = (text: string, ours = true): string[] => saidLeaders(text, "Example IT Group", "u", ours).map((x) => `${x.name} / ${x.title}`);
eq("G8 their own site, in a sentence", [
  said("Our CEO, Jo Example, started the company in a spare room."),
  said("Jo Example, founder and CEO of Example IT Group, has spent 20 years in IT."),
  said("Jo Example is our president."),
  said("Meet Jo Example, our Founder"),
  said("Example IT Group was founded in 2004 by Jo Example and Sam Sample."),
  said("Founded by Jo Example"),
  said("The company was started in 2004 by Jo Example."),
], [["Jo Example / CEO"], ["Jo Example / Founder and CEO"], ["Jo Example / President"], ["Jo Example / Founder"], ["Jo Example / Founder", "Sam Sample / Founder"], ["Jo Example / Founder"], ["Jo Example / Founder"]]);
eq("G8b but never a customer, a vendor, or a bare name and title", [
  said("Pat Placeholder, CEO of Other Widgets, says they fixed everything."),
  said("Pat Placeholder, CEO"),
  said("Other Widgets CEO Pat Placeholder spoke at our event."),
  said("Other Widgets was founded by Pat Placeholder."),
  said("Jo Example, Vice President of Sales at Example IT Group"),
  said("Our CEO, Jo Example, started the company.", false),
], [[], [], [], [], [], []]);
eq("G8c two parts of a sentence that only touch are not a name and a title", [
  said("After watching elephants in the Example River our CEO and his wife were smitten."),
  said("After a week in Costa Example, our CEO decided to hire."),
  said("On a trip to Costa Example, our CEO met a partner."),
  said("Jo Example, our CEO and founder, grew up in Tulsa."),
], [[], [], [], ["Jo Example / CEO and founder"]]);
eq("G8d who founded it, said the other way round; working there, or founding a part of it, is not that", [
  said("Jo Example founded Example IT Group in 2004 when nobody else would."),
  said("Jo Example co-founded the company in a spare room."),
  said("Jo Example started at Example IT Group as an engineer."),
  said("Jo Example established Example IT Group's Austin office."),
  said("Pat Placeholder founded Other Widgets."),
], [["Jo Example / Founder"], ["Jo Example / Founder"], [], [], []]);
const intro = (about: string): string[] => introduced({ url: "u", html: `<h3>Jo Example</h3><p>${about}</p>`, text: "" }, "Example IT Group").map((p) => `${p.name} / ${p.title}`);
eq("G8e a name as a heading, then their job by first name", [
  intro("Jo serves as Chief Executive Officer at Example IT Group, bringing three decades of work."),
  intro("Jo is our founder and CEO."),
  intro("Jo is the CEO of Other Widgets."),
  intro("Jo is a network engineer at Example IT Group."),
  intro("Sam is the CEO of Example IT Group."),
], [["Jo Example / Chief Executive Officer"], ["Jo Example / Founder and CEO"], [], [], []]);
const LD = `<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"Example IT Group","founder":{"@type":"Person","name":"Jo Example"}},{"@type":"Person","name":"Sam Sample","jobTitle":"Chief Technology Officer"},{"@type":"Person","name":"Pat Placeholder","jobTitle":"CEO","worksFor":{"@type":"Organization","name":"Other Widgets"}},{"@type":"Person","name":"Lee Lorem","jobTitle":"President","worksFor":{"name":"Example IT Group"}}]}</script><script type="application/ld+json">{ not json</script>`;
eq("G9 the page's own data: a founder, or a person with a leader's title here", jsonLdPeople(LD, "Example IT Group", "u").map((x) => `${x.name} / ${x.title}`), ["Jo Example / Founder", "Lee Lorem / President"]);
const quiet = { url: "https://exampleitgroup.com/about", html: `<h1>About Example IT Group</h1><p>Our CEO, Jo Example, started the company in a spare room.</p>`, text: "" };
eq("G10 a site with no team page still names its CEO in a sentence", siteFacts([homePage, quiet], { name: "Example IT Group" }, msp).leader, { name: "Jo Example", title: "CEO", url: quiet.url });
eq("G10c a bare name and title on the home page is nobody: that is where customers are quoted", siteFacts([homePage], { name: "Example IT Group" }, msp).leader, null);
check("G10b and a team page outranks the sentence", siteFacts([homePage, { ...quiet, html: `${quiet.html}<p>Our founder, Sam Sample, retired in 2019.</p>` }, teamPage], { name: "Example IT Group" }, msp).leader?.url === teamPage.url);
const MAP = `<?xml version="1.0"?><urlset><url><loc>https://exampleitgroup.com/</loc></url><url><loc>https://exampleitgroup.com/services/server-management/</loc></url><url><loc>https://exampleitgroup.com/about/leadership-team/</loc></url><url><loc>https://exampleitgroup.com/about/</loc></url><url><loc>https://other-site.com/team/</loc></url><url><loc>https://exampleitgroup.com/blog/2024/01/meet-the-team/</loc></url><url><loc><![CDATA[https://exampleitgroup.com/our-team]]></loc></url></urlset>`;
eq("G11 leadership pages listed in the site's own sitemap", sitemapLinks(MAP, "https://www.exampleitgroup.com/", ["https://exampleitgroup.com/", "https://exampleitgroup.com/about"]), {
  pages: ["https://exampleitgroup.com/about/leadership-team/", "https://exampleitgroup.com/our-team"],
  maps: [],
});
{
  // One telling word, so other businesses answer to it too.
  const one = { name: "Harlowe, Inc.", nameKey: nameKey("Harlowe, Inc."), city: "Tulsa", state: "OK" };
  const page = (words: string): SitePage[] => [{ url: "https://harlowe.com/", html: `<h1>Harlowe</h1><p>${words}</p>`, text: "" }];
  const theirs = (words: string, c: { name: string; city: string | null; state: string | null } = one, how = "address", shown = "") => siteIsTheirs(words ? page(words) : [], c, msp, how, shown);
  eq("G14 a one-word name: another trade, or the same trade somewhere else, is another business", [theirs("Fine garden furniture. Tulsa, Oklahoma."), theirs("Managed IT services in Leeds and Austin, Texas."), theirs("Managed IT services.")], [false, false, false]);
  eq("G14b …theirs is in the lane and shows their city, their state or a big city there", [theirs("Managed IT services in Tulsa."), theirs("Managed IT services across Oklahoma."), theirs("Managed IT services. 1 Example St, Broken Arrow, OK 74012"), theirs("Managed IT services. Broken Arrow, OK")], [true, true, true, true]);
  eq("G14c …on a page, or in what Google shows of that site", [theirs("Managed IT services.", one, "address", "Harlowe | IT support in Tulsa"), theirs("", one, "address", "Harlowe | IT support in Tulsa"), theirs("", one), theirs("", one, "address", "Harlowe | Sofas")], [true, true, false, false]);
  eq("G14d with no city or state on file there is nothing to compare", theirs("Managed IT services.", { ...one, city: null, state: null }), true);
  const two = { name: "Harlowe Pinebrook Group", city: "Tulsa", state: "OK" };
  eq("G14e a longer name is judged as before: the page names them, or the address does when nothing loads", [
    siteIsTheirs([{ url: "u", html: "<h1>Harlowe Pinebrook Group</h1>", text: "" }], two, msp, "named"),
    siteIsTheirs([{ url: "u", html: "<h1>Somebody Else</h1>", text: "" }], two, msp, "address"),
    siteIsTheirs([], two, msp, "address"),
    siteIsTheirs([], two, msp, "initials"),
  ], [true, false, true, false]);
  const three = { name: "Harlowe Network Consulting", city: "Tulsa", state: "OK" };
  const named = (words: string) => siteIsTheirs([{ url: "u", html: `<p>Harlowe Network Consulting. IT support. ${words}</p>`, text: "" }], three, msp, "address");
  eq("G14f three words with one telling: only another state rules it out", [named(""), named("Serving Texas."), named("Serving Texas and Oklahoma.")], [true, false, true]);
  const unread = (domain: string, name = "Harlowe Logistics") => siteIsTheirs([], { name, city: "Tulsa", state: "OK", domain }, freight, "address");
  eq("G14h a site that won't load stands when its address has more than the one shared word", [unread("harlowelogistics.com"), unread("harlowe.com"), unread("harlowe.com", "Harlowe, Inc.")], [true, false, false]);
  const serp = [
    { url: "https://harloweit.com/", title: "Harlowe IT", description: "" },
    { url: "https://harlowe.com/", title: "Harlowe", description: "" },
    { url: "https://harlowe.com/shop", title: "Sofas", description: "" },
    { url: "https://www.zoominfo.com/c/harlowe", title: "Harlowe", description: "" },
  ];
  eq("G14g every site it could be, in order, each one once", [sitesFromResults(serp, one).map((s) => s.website), websiteFromResults(serp, one)?.website], [["https://harloweit.com/", "https://harlowe.com/"], "https://harloweit.com/"]);
}
eq("G11b a sitemap of sitemaps: the page lists, not the posts", sitemapLinks(`<sitemapindex><sitemap><loc>https://exampleitgroup.com/post-sitemap.xml</loc></sitemap><sitemap><loc>https://exampleitgroup.com/page-sitemap.xml</loc></sitemap><sitemap><loc>https://other-site.com/page-sitemap.xml</loc></sitemap></sitemapindex>`, "https://exampleitgroup.com/", []), {
  pages: [],
  maps: ["https://exampleitgroup.com/page-sitemap.xml"],
});
const guesses = leaderGuesses("https://exampleitgroup.com/", ["https://exampleitgroup.com/", "https://www.exampleitgroup.com/team/"]);
check("G12 the usual addresses, on their own site only, never one already read", guesses.includes("https://exampleitgroup.com/leadership") && !guesses.includes("https://exampleitgroup.com/team") && guesses.every((u) => new URL(u).hostname === "exampleitgroup.com" && mayFetch(u)));
eq("G13 a web address that is the name of their LinkedIn page", websiteFromResults([{ url: "https://exgrp.com/services", title: "Managed IT", description: "" }], { ...co, linkedinUrl: "https://www.linkedin.com/company/exgrp" })?.how, "linkedin");
eq("G13b part of the name in the address: only their own front page, or a site that comes up twice", [
  websiteFromResults([{ url: "https://thinkexample.com/", title: "Example IT Group, Inc. | Managed IT in Tulsa", description: "" }], co)?.how,
  websiteFromResults([{ url: "https://thinkexample.com/contact", title: "Contact Example IT Group", description: "" }, { url: "https://thinkexample.com/about", title: "About", description: "" }], co)?.how,
  websiteFromResults([{ url: "https://exampledirectory.com/c/example-it-group", title: "Example IT Group - Overview", description: "" }], co),
  websiteFromResults([{ url: "https://thinkexample.com/", title: "Think Example | Garden furniture", description: "" }], co),
], ["named", "named", null, null]);

// ── F ───────────────────────────────────────────────────────────────────────
const read = (f: string): string => readFileSync(f, "utf8");
const schema = read("prisma/schema.prisma");
const model = (name: string): string => new RegExp(`model ${name} \\{[\\s\\S]*?\\n\\}`).exec(schema)?.[0] ?? "";
check("F1 one row per company name, for good", /@@unique\(\[userId, nameKey\]\)/.test(model("BrokerCompany")));
check("F1b one row per domain, for good", /@@unique\(\[userId, domain\]\)/.test(model("BrokerCompany")));
check("F1c a search is never saved twice", /@@unique\(\[userId, query\]\)/.test(model("BrokerSearch")));
check("F1d a cleared company keeps its row", /deletedAt\s+DateTime\?/.test(model("BrokerCompany")));
const io = read("src/lib/broker-io.ts");
const pure = read("src/lib/broker.ts");
const EMAIL_IO = "src/lib/broker-email-io.ts";
const SOURCES = [
  "src/lib/broker.ts",
  "src/lib/broker-io.ts",
  "src/lib/broker-email.ts",
  EMAIL_IO,
  "src/app/api/broker/runs/route.ts",
  "src/app/api/broker/runs/[id]/step/route.ts",
  "src/app/api/broker/emails/route.ts",
  "src/app/api/broker/companies/[id]/route.ts",
  "src/app/api/broker/csv/route.ts",
  "src/app/(dashboard)/broker/page.tsx",
  "src/app/(dashboard)/broker/broker-generator.tsx",
  "src/app/(dashboard)/broker/pipeline/find-emails.tsx",
];
const CLIENT = SOURCES.filter((f) => /(broker-generator|find-emails)\.tsx$/.test(f));
for (const f of SOURCES) {
  const src = read(f).replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  check(`F2 ${f} never deletes a row`, !/\.delete(Many)?\(|\bDELETE\s+FROM\b|\$executeRaw|\$queryRaw/i.test(src));
  check(`F3 ${f} uses no paid service but Serper, and no AI`, !/firecrawl|outscraper|openai|extractOwnersAI|anthropic/i.test(src));
  // The email sources file is the one place that calls a service; I9 pins which.
  check(`F4 ${f} never calls fetch on a page itself`, CLIENT.includes(f) || f === EMAIL_IO || !/\bfetch\(/.test(src));
}
for (const f of CLIENT) {
  const calls = Array.from(read(f).matchAll(/fetch\(\s*[`"']([^`"']*)/g));
  check(`F4b ${f} only calls this app's own API`, calls.length > 0 && calls.every((m) => m[1].startsWith("/api/broker/")));
}
for (const f of SOURCES.filter((s) => s.includes("/api/"))) check(`F5 ${f} needs a sign-in`, /getServerSession\(authOptions\)/.test(read(f)) && /status: 401/.test(read(f)));
// ── H ───────────────────────────────────────────────────────────────────────
// Saving credits: nothing is paid for that a free look could settle.
eq("H1 the addresses a name suggests: the whole name first, then looser ones", siteGuesses({ name: "Example IT Group, Inc.", country: "US", linkedinUrl: "https://www.linkedin.com/company/exgrp" }), [
  "https://exampleitgroup.com/",
  "https://exgrp.com/",
  "https://example.com/",
]);
eq("H1b Canada tries .ca too", siteGuesses({ name: "Exampletek", country: "CA" }), ["https://exampletek.com/", "https://exampletek.ca/"]);
eq("H1c no guess is ever a LinkedIn address", siteGuesses({ name: "LinkedIn", country: "US", linkedinUrl: "https://www.linkedin.com/company/linkedin" }), []);
const FRONT = "Example IT Group | Managed IT services and help desk for growing firms";
eq("H2 a guessed address counts only when the page names them, is in the lane, and shows their city or state", [
  isTheirSite(`${FRONT}. 1 Example St, Tulsa`, co, msp),
  isTheirSite(`${FRONT}. Serving all of Oklahoma`, co, msp),
  isTheirSite(`${FRONT}. 1 Example St, Sampletown, OK 74103`, co, msp),
], [true, true, true]);
eq("H2b never the same name somewhere else, another trade, another company, or a parked address", [
  isTheirSite(FRONT, co, msp),
  isTheirSite(`${FRONT}. 1 Example St, Leeds. It is OK to call us.`, co, msp),
  isTheirSite("Example IT Group. Fine garden furniture since 1990. Tulsa, Oklahoma.", co, msp),
  isTheirSite("Other Widgets | Managed IT services in Tulsa, Oklahoma", co, msp),
  isTheirSite(`${FRONT}. Tulsa, Oklahoma. This domain is for sale. Buy this domain today.`, co, msp),
], [false, false, false, false, false]);
eq("H3 a company whose LinkedIn snippet doesn't show the lane is left out before anything is spent", [
  laneShown(msp, { name: "Example Group", snippet: "51-200 employees. Headquarters: Tulsa, Oklahoma. Specialties: Office furniture." }),
  laneShown(msp, { name: "Example Group", snippet: "51-200 employees. Headquarters: Tulsa, Oklahoma. Specialties: Managed IT Services, Help Desk." }),
  laneShown(freight, { name: "Example Freight", snippet: "51-200 employees." }),
], [false, true, true]);
const find = io.slice(io.indexOf("const hit = companyFromResult(r);"), io.indexOf("companies.push("));
check("H3b that is judged in the find step, with no search or page fetch in between", /laneShown\(lane, hit\.company\)\) leftOut\("lane"\)/.test(find) && !/searchOnce|budget\.spend|fetch|readSite|guessSite/.test(find), find);
const inFill = (needle: string): number => io.indexOf(needle, io.indexOf("async function fill("));
check("H4 the free address guess comes before the website search", inFill("guessSite(c, lane)") > 0 && inFill("guessSite(c, lane)") < inFill('kind: "site"'));
check("H4b a company with a guessed website spends no website search", /if \(!c\.siteSearchedAt && !c\.website\) \{[\s\S]{0,400}save\(\{ siteSearchedAt: new Date\(\), website, websiteHow: "guessed"/.test(io));
check("H5 their own site is read before any search for who runs it", inFill("readSite(c.website") > 0 && inFill("readSite(c.website") < inFill('kind: "leader"'));
check("H5b and that search is spent only when the site named nobody", /if \(!c\.leaderName && !c\.leaderSearchedAt\) \{\s*if \(!budget\.spend\(\)\)[\s\S]{0,200}kind: "leader"/.test(io));
check("H5c no search is spent on an address any more", !/kind: "email"/.test(io) && !/emailQuery|emailInResults/.test(io));
check("H6 every search is saved with what it found", /found\s+Json\?/.test(model("BrokerSearch")) && /brokerSearch\s*\.create\(\{ data: \{ userId, \.\.\.s, results: r\.results\.length, found: r\.results/.test(io));
check("H6b and a query sent before hands those results back instead of being sent again", /if \(before\) return \{ ok: true, results: resultsOf\(before\.found\), repeat: true \};/.test(io));
check("H6c a repeat is never charged to the run", (io.match(/if \("repeat" in r\) budget\.refund\(\);/g) ?? []).length >= 2);
// Who runs it, in the shapes Google really shows a profile.
eq("H7 a long headline, then LinkedIn's own line for where they work", leaderFromResults([
  li("Jo Example - Parent, CEO at Example, Coach, ...", "Jo Example. Parent, CEO at Example, Coach, Author, Speaker. Example IT Group Example University. Tulsa, Oklahoma, United States."),
], IT), { name: "Jo Example", title: "CEO", url: PROFILE });
eq("H7b the same headline with another employer listed is nobody", leaderFromResults([
  li("Jo Example - Parent, CEO at Example, Coach, ...", "Jo Example. Parent, CEO at Example, Coach, Author, Speaker. Other Widgets Example University. Tulsa, Oklahoma, United States."),
], IT), null);
eq("H7c a second job somewhere else doesn't make a vice president the president", leaderFromResults([
  li("Sam Sample - Executive VP at Example IT Group ...", "Sam Sample. Executive VP at Example IT Group, Inc. President Other Widgets, LLC. Example IT Group Example University."),
], IT), null);
const TRADES = { name: "ExampleIT", city: "Tulsa", state: "OK", linkedinUrl: "https://www.linkedin.com/company/example-computer-services", domain: "exampleit.com" };
eq("H8 a company listed under the name of its LinkedIn page", leaderFromResults([
  li("Jo Example - CEO, Trusted Advisor / Managed Services ...", "... Experience. CEO. Example Computer Services. Jan 1997 - Present 30 years. Tulsa, Oklahoma. Websites. Company Website: http://www.exampleit.com.", PROFILE, "Tulsa, Oklahoma, United States · CEO · Example Computer Services"),
], TRADES), { name: "Jo Example", title: "CEO", url: PROFILE });
eq("H8b without that page's name, the same result is nobody's", leaderFromResults([
  li("Jo Example - CEO, Trusted Advisor / Managed Services ...", "Experience. CEO. Example Computer Services. Jan 1997 - Present 30 years. Tulsa, Oklahoma.", PROFILE, "Tulsa, Oklahoma, United States · CEO · Example Computer Services"),
], { name: "ExampleIT", city: "Tulsa", state: "OK" }), null);
eq("H8c Google's line gives another job at the company: passed over, whatever the headline says", leaderFromResults([
  li("Sam Sample - Owner of my own time | LinkedIn", "Experience: Example IT Group", "https://www.linkedin.com/in/sam", "Tulsa, Oklahoma, United States · Account Executive · Example IT Group"),
  li("Lee Lorem - President | LinkedIn", "Experience: Example IT Group", "https://www.linkedin.com/in/lee", "Tulsa, Oklahoma, United States · President · Other Widgets"),
], IT), null);
eq("H9 the company's name spaced differently is still the company", [leaderRank("CEO at Example IT", "ExampleIT"), leaderRank("CEO at Example Tea", "ExampleIT")], [1, null]);

// ── I ───────────────────────────────────────────────────────────────────────
// Addresses from the free sources.
eq("I1 an address spelled out to dodge scrapers is still read", addressesIn(`<p>Write to jo [at] ${D.replace(".com", "")} [dot] com or sam(at)${D}</p>`), [`jo@${D}`, `sam@${D}`]);
eq("I1b a plain one and a mailto as before; words that only look like one are not", [
  addressesIn(`<a href="mailto:Jo.Example@${D}">Email Jo</a>`),
  addressesIn("<p>Meet us [at] the office. We open at nine.</p>"),
], [[`jo.example@${D}`], []]);
eq("I2 a format read off an address's shape, only when the shape leaves no doubt", [
  shapeFormat(`sam.sample@${D}`), shapeFormat(`s.sample@${D}`), shapeFormat(`sam_sample@${D}`), shapeFormat(`sam-sample@${D}`),
  shapeFormat(`ssample@${D}`), shapeFormat(`sam@${D}`), shapeFormat(`info@${D}`), shapeFormat(`customer.service@${D}`), shapeFormat(`tech.support@${D}`), shapeFormat(`sam.q.sample@${D}`),
], ["first.last", "f.last", "first_last", "first-last", null, null, null, null, null, null]);
eq("I2b a colleague's address sets the guess, with that address as the reason", [
  guessEmail("Jo Example", D, [pub(`info@${D}`), pub(`s.sample@${D}`)], []),
  learnedFormat("Jo Example", D, [pub(`jo.example@${D}`)], []),
  learnedFormat("Jo Example", D, [pub("sam.sample@othercompany.com")], []),
], [{ email: `j.example@${D}`, why: `same format as s.sample@${D}` }, null, null]);
eq("I3 the guesses worth a mailbox check: three at most, a learned format first", [
  guessOrder("Jo Example", D, null),
  guessOrder("Jo Example", D, "f.last"),
  guessOrder("Jo Example", D, "first"),
  guessOrder("Jo", D, null),
], [[`jo@${D}`, `jexample@${D}`, `jo.example@${D}`], [`j.example@${D}`, `jo@${D}`, `jexample@${D}`], [`jo@${D}`, `jexample@${D}`, `jo.example@${D}`], []]);
const NOTHING: EmailFacts = { email: null, emailSource: null, emailKind: null, emailCheck: null, emailCheckBy: null, emailGuess: null, emailGuessWhy: null };
const E = `jo.example@${D}`;
const says = (r: Partial<EmailFacts>) => {
  const s = emailStanding({ ...NOTHING, ...r });
  return [s.as, s.says, s.exported];
};
eq("I4 what a row may say about its address", [
  says({ email: E, emailSource: `https://${D}/contact`, emailKind: "site" }),
  says({ email: E, emailSource: "https://www.example-news.com/story", emailKind: "search" }),
  says({ email: E, emailSource: `${REGISTRY.resource}?dot_number=1`, emailKind: "fmcsa" }),
  says({ email: E, emailKind: "datagma", emailCheck: "valid", emailCheckBy: CHECKER.name }),
  says({ email: E, emailKind: "hunter", emailCheck: "valid", emailCheckBy: "Hunter" }),
  says({ email: E, emailKind: "hunter", emailCheck: "catchAll", emailCheckBy: CHECKER.name }),
  says({ email: E, emailKind: "prospeo", emailCheck: "unknown", emailCheckBy: CHECKER.name }),
  says({ email: E }),
], [
  ["theirs", "on their site", true],
  ["theirs", "shown on example-news.com", true],
  ["theirs", "on their FMCSA filing", true],
  ["theirs", "found by Datagma, mailbox confirmed by QuickEmailVerification", true],
  ["theirs", "found by Hunter, mailbox confirmed by Hunter", true],
  ["theirs", "found by Hunter, can't be confirmed: their server accepts every address", false],
  ["theirs", "found by Prospeo, the mailbox check gave no answer", false],
  ["none", "", false],
]);
eq("I4b a guess stays a guess whatever a check says, and is never exported", [
  says({ emailGuess: E, emailGuessWhy: "one of the three usual formats", emailCheck: "valid", emailCheckBy: CHECKER.name }),
  says({ emailGuess: E, emailGuessWhy: "the most common format, not checked", emailCheck: "catchAll", emailCheckBy: CHECKER.name }),
  says({ emailGuess: E, emailGuessWhy: "the most common format, not checked" }),
  says({ emailCheck: "invalid", emailCheckBy: CHECKER.name }),
], [
  ["guess", "guess, mailbox check passed", false],
  ["guess", "guess, can't be confirmed: their server accepts every address", false],
  ["guess", "the most common format, not checked", false],
  ["none", "none found: the usual formats don't exist at their domain", false],
]);
eq("I4c the CSV: a found address with its mailbox confirmed goes out, naming who found it; an unconfirmed one and a checked guess don't", [
  csvRows([{ ...row, email: E, emailKind: "datagma", emailCheck: "valid", emailCheckBy: CHECKER.name }]).map((r) => [r[0], r[10]]),
  csvRows([{ ...row, email: E, emailKind: "hunter", emailSource: "https://example-news.com/story", emailCheck: "valid", emailCheckBy: CHECKER.name }]).map((r) => r[10]),
  csvRows([{ ...row, email: E, emailKind: "hunter", emailCheck: "catchAll", emailCheckBy: CHECKER.name }]),
  csvRows([{ ...row, emailGuess: E, emailGuessWhy: "one of the three usual formats", emailCheck: "valid", emailCheckBy: CHECKER.name }]),
], [[[E, "found by Datagma, mailbox confirmed by QuickEmailVerification"]], ["https://example-news.com/story"], [], []]);
const OPEN = { ...NOTHING, leaderName: "Jo Example", domain: D, emailAsked: [] as string[] };
eq("I5 a row is open while a source that has a key could still add to it", [
  emailOpen(OPEN, []),
  emailOpen(OPEN, ["hunter"]),
  emailOpen({ ...OPEN, emailAsked: ["hunter"] }, ["hunter"]),
  emailOpen({ ...OPEN, emailAsked: ["hunter"] }, ["hunter", "qev"]),
  emailOpen({ ...OPEN, emailAsked: ["hunter", "qev"] }, ["hunter", "qev"]),
  emailOpen({ ...OPEN, email: E, emailSource: `https://${D}/contact`, emailKind: "site" }, ["hunter", "qev"]),
  emailOpen({ ...OPEN, email: E, emailKind: "hunter", emailCheck: "valid", emailCheckBy: "Hunter", emailAsked: ["hunter"] }, ["hunter", "qev"]),
  emailOpen({ ...OPEN, email: E, emailKind: "hunter", emailCheck: "valid", emailCheckBy: CHECKER.name, emailAsked: ["hunter"] }, ["hunter", "qev"]),
  emailOpen({ ...OPEN, leaderName: null }, ["hunter", "qev"]),
], [false, true, false, true, false, false, true, false, false]);
eq("I6 the finders, in the order they are asked, each with a reader", [FINDERS.map((f) => f.id), Object.keys(FINDER_READS)], [["datagma", "prospeo", "hunter", "getprospect"], ["datagma", "prospeo", "hunter", "getprospect"]]);
eq("I6b Hunter: an address with the page it was seen on; none; a server that accepts everything; out of credits; too fast", [
  hunterRead(200, { data: { email: E, score: 97, accept_all: false, sources: [{ domain: "example-news.com", uri: "https://example-news.com/story" }], verification: { status: "valid" } } }),
  hunterRead(200, { data: { email: null, sources: [], verification: { status: null } } }),
  hunterRead(200, { data: { email: E, accept_all: true, sources: [], verification: { status: "accept_all" } } }),
  hunterRead(429, { errors: [{ id: "too_many_requests", code: 429 }] }),
  hunterRead(403, { errors: [{ id: "too_many_requests", code: 403 }] }),
  hunterRead(401, null),
  hunterRead(500, null),
], [
  { ok: true, hit: { email: E, status: "valid", seenAt: "https://example-news.com/story" } },
  { ok: true, hit: null },
  { ok: true, hit: { email: E, status: "catchAll", seenAt: null } },
  { ok: false, reason: "quota" },
  { ok: false, reason: "rate" },
  { ok: false, reason: "key" },
  { ok: false, reason: "failed" },
]);
eq("I6c GetProspect: only an address it confirmed; not found; out of credits; a timeout is nothing", [
  getprospectRead(200, { success: true, data: { email: E, status: "valid", domain_status: "accept_all" } }),
  getprospectRead(200, { success: false, data: { email: null, status: "not_found", domain_status: "accept_all" }, errors: [{ name: "NOT_FOUND" }] }),
  getprospectRead(402, { success: false, data: null, errors: [{ name: "PAYMENT_REQUIRED" }] }),
  getprospectRead(408, { success: false, errors: [{ name: "TIMEOUT" }] }),
], [{ ok: true, hit: { email: E, status: "valid", seenAt: null } }, { ok: true, hit: null }, { ok: false, reason: "quota" }, { ok: false, reason: "failed" }]);
eq("I6d Prospeo: a verified address; nobody; a masked address is not one; out of credits; a refused key", [
  prospeoRead(200, { error: false, person: { email: { status: "VERIFIED", revealed: true, email: E } } }),
  prospeoRead(400, { error: true, error_code: "NO_MATCH" }),
  prospeoRead(200, { error: false, person: { email: { status: "VERIFIED", revealed: true, email: `jo.*****@${D}` } } }),
  prospeoRead(400, { error: true, error_code: "INSUFFICIENT_CREDITS" }),
  prospeoRead(400, { error: true, error_code: "INVALID_API_KEY" }),
  prospeoRead(429, null),
  prospeoRead(400, { error: true, error_code: "INTERNAL_ERROR" }),
], [{ ok: true, hit: { email: E, status: "valid", seenAt: null } }, { ok: true, hit: null }, { ok: true, hit: null }, { ok: false, reason: "quota" }, { ok: false, reason: "key" }, { ok: false, reason: "rate" }, { ok: false, reason: "failed" }]);
eq("I6e Datagma: verified; on a server that accepts everything; nobody; an error message is not nobody", [
  datagmaRead(200, { email: E, status: "verified", cachAll: false }),
  datagmaRead(200, { email: E, status: "verified", cachAll: true }),
  datagmaRead(200, { email: E, status: "unverified" }),
  datagmaRead(200, { email: "", status: "" }),
  datagmaRead(200, { code: 16, message: "invalid api id", details: [] }),
  datagmaRead(429, null),
], [{ ok: true, hit: { email: E, status: "valid", seenAt: null } }, { ok: true, hit: { email: E, status: "catchAll", seenAt: null } }, { ok: true, hit: { email: E, status: "unknown", seenAt: null } }, { ok: true, hit: null }, { ok: false, reason: "failed" }, { ok: false, reason: "rate" }]);
eq("I6e2 Datagma as it really answers: \"Valid\" with an address, \"NotFound\" with none", [
  datagmaRead(200, { email: E, emailDomain: D, status: "Valid", patterns: [], mxfound: null, smtpCheck: null, cachAll: null, mostProbableEmail: [] }),
  datagmaRead(200, { email: null, emailDomain: D, status: "NotFound", patterns: [], cachAll: null, mostProbableEmail: [] }),
], [{ ok: true, hit: { email: E, status: "valid", seenAt: null } }, { ok: true, hit: null }]);
eq("I6g the others as they really answer a miss and a hit", [
  hunterRead(200, { data: { first_name: null, last_name: null, email: null, score: null, domain: D, accept_all: null, sources: [], verification: { date: null, status: null } }, meta: { params: {} } }),
  prospeoRead(400, { error: true, error_code: "NO_MATCH" }),
  getprospectRead(200, { success: true, data: { email: E, status: "valid", account: "jo.example", domain: D, domain_status: "valid", free_email: false }, metadata: { credits: { email_search: 49 } } }),
  qevRead(200, { result: "valid", reason: "accepted_email", disposable: "false", accept_all: "true", role: "false", free: "false", safe_to_send: "false", success: "true", message: "" }),
], [{ ok: true, hit: null }, { ok: true, hit: null }, { ok: true, hit: { email: E, status: "valid", seenAt: null } }, { ok: true, check: "catchAll", charged: true }]);
eq("I6f what a finder is asked: first and last name, and one line to save it under", [nameParts("Dr. Jo Q. Example Jr."), nameParts("Jo"), finderSubject("Jo  Example", "ExampleITGroup.com")], [{ first: "Jo", last: "Example", full: "Jo Example" }, null, `jo example @${D}`]);
eq("I7 the mailbox check: exists; exists on a server that accepts everything (proves nothing); doesn't; no answer (free); out of checks", [
  qevRead(200, { result: "valid", reason: "accepted_email", accept_all: "false", safe_to_send: "true" }),
  qevRead(200, { result: "valid", reason: "accepted_email", accept_all: "true", safe_to_send: "false" }),
  qevRead(200, { result: "valid", accept_all: true }),
  qevRead(200, { result: "invalid", reason: "rejected_email", accept_all: "false" }),
  qevRead(200, { result: "unknown", reason: "timeout" }),
  qevRead(402, { success: "false", message: "Low credit. Payment required" }),
  qevRead(429, null),
  qevRead(401, null),
], [
  { ok: true, check: "valid", charged: true },
  { ok: true, check: "catchAll", charged: true },
  { ok: true, check: "catchAll", charged: true },
  { ok: true, check: "invalid", charged: true },
  { ok: true, check: "unknown", charged: false },
  { ok: false, reason: "quota" },
  { ok: false, reason: "rate" },
  { ok: false, reason: "key" },
]);
eq("I8 freight: the numbers a broker prints on its own site", [
  usdotIn("Example Freight | USDOT 1234567 | MC-765432"), usdotIn("US DOT# 1234567"), usdotIn("DOT Number: 1234567"), usdotIn("Visit example.dot.com since 2024"), usdotIn("An anecdote 1234567"),
  mcIn("Example Freight | USDOT 1234567 | MC-765432"), mcIn("MC# 765432"), mcIn("MC Number 765432"), mcIn("since MC 2024"),
], ["1234567", "1234567", "1234567", null, null, "765432", "765432", "765432", null]);
const FR = { name: "Example Freight, Inc.", city: "Columbus", state: "OH" };
eq("I8b the filing is looked up by that number, else by name within the state, else not at all", [
  registryAsk({ ...FR, usdot: "1234567", mc: "765432" }),
  registryAsk({ ...FR, usdot: null, mc: "765432" })?.params,
  registryAsk({ ...FR, usdot: null, mc: null }),
  registryAsk({ ...FR, name: "O'Example Freight", usdot: null, mc: null })?.params.$where,
  registryAsk({ ...FR, state: null, usdot: null, mc: null }),
], [
  { subject: "dot:1234567", params: { $select: REGISTRY.fields, $limit: "10", dot_number: "1234567" }, byNumber: true },
  { $select: REGISTRY.fields, $limit: "10", docket1prefix: "MC", docket1: "765432" },
  { subject: "name:example freight|OH", params: { $select: REGISTRY.fields, $limit: "10", $where: "(upper(legal_name) like 'EXAMPLE FREIGHT%' OR upper(dba_name) like 'EXAMPLE FREIGHT%') AND phy_state='OH' AND status_code='A'" }, byNumber: false },
  "(upper(legal_name) like 'O''EXAMPLE FREIGHT%' OR upper(dba_name) like 'O''EXAMPLE FREIGHT%') AND phy_state='OH' AND status_code='A'",
  null,
]);
const filing = (over: Record<string, string> = {}) => ({ legal_name: "EXAMPLE FREIGHT LLC", dba_name: "", dot_number: "1234567", status_code: "A", company_officer_1: "JO EXAMPLE, PRESIDENT", company_officer_2: "", email_address: "JEXAMPLE@EXAMPLEFREIGHT.COM", mcs150_date: "20240315", phy_city: "COLUMBUS", phy_state: "OH", ...over });
eq("I8c the record that is theirs: the one with an address, with its date and where to see it", registryPick([filing({ dot_number: "222", email_address: "", company_officer_1: "" }), filing(), filing({ legal_name: "EXAMPLE FREIGHT SYSTEMS INC", dot_number: "333" })], FR, false), {
  dot: "1234567",
  name: "EXAMPLE FREIGHT LLC",
  email: "jexample@examplefreight.com",
  officers: ["JO EXAMPLE, PRESIDENT"],
  state: "OH",
  filed: "2024-03-15",
  url: `${REGISTRY.resource}?dot_number=1234567`,
});
eq("I8d never another company: a longer name, another state; a number off their site may be filed under another name in their city", [
  registryPick([filing({ legal_name: "EXAMPLE FREIGHT SYSTEMS INC" })], FR, false),
  registryPick([filing({ phy_state: "TX" })], FR, false),
  registryPick([filing({ legal_name: "B & L SYSTEMS LLC" })], FR, true)?.name,
  registryPick([filing({ legal_name: "B & L SYSTEMS LLC", phy_city: "DALLAS", phy_state: "TX" })], FR, true),
  registryPick({ message: "Too many requests" }, FR, true),
], [null, null, "B & L SYSTEMS LLC", null, null]);
eq("I8e an officer is the decision maker only when the filing gives a title that says so", [
  officerLeader(["JO EXAMPLE, PRESIDENT"], "u"),
  officerLeader(["PAT PLACEHOLDER, DISPATCHER", "JO EXAMPLE CEO/OWNER"], "u"),
  officerLeader(["JO EXAMPLE - MANAGING MEMBER"], "u")?.title,
  officerLeader(["JO EXAMPLE C.E.O."], "u")?.title,
  officerLeader(["SAM SAMPLE VICE PRESIDENT"], "u"),
  officerLeader(["JO EXAMPLE"], "u"),
  officerLeader(["EXAMPLE FREIGHT LLC, OWNER"], "u"),
], [{ name: "Jo Example", title: "President", url: "u" }, { name: "Jo Example", title: "CEO and Owner", url: "u" }, "Managing Member", "CEO", null, null, null]);
eq("I9 pages of their own site that tend to print an address, never one already read", addressPages("https://www.exampleitgroup.com/", ["https://exampleitgroup.com/contact", "https://www.exampleitgroup.com/about/"]), [
  "https://www.exampleitgroup.com/contact-us", "https://www.exampleitgroup.com/about-us", "https://www.exampleitgroup.com/team", "https://www.exampleitgroup.com/our-team", "https://www.exampleitgroup.com/leadership",
  "https://www.exampleitgroup.com/company", "https://www.exampleitgroup.com/privacy", "https://www.exampleitgroup.com/privacy-policy", "https://www.exampleitgroup.com/news",
]);
const addr = io.slice(io.indexOf("async function address("), io.indexOf("// One step of a run"));
check("I10 an address never costs a search", addr.length > 500 && !/searchOnce|searchWeb|budget\.spend/.test(addr));
check("I10b cheapest first: their site, then the finders, then the mailbox check of a guess", addr.indexOf("readAddresses(") > 0 && addr.indexOf("readAddresses(") < addr.indexOf("for (const f of FINDERS)") && addr.indexOf("for (const f of FINDERS)") < addr.indexOf("guessOrder("));
check("I10c a finder is never asked the same thing twice, and what it said is kept", /let got = await asked\(userId, f\.id, subject\);[\s\S]{0,400}got = await askFinder\(f\.id, who, domain\);/.test(addr) && /if \(fresh\) await keep\(userId, c\.id, f\.id, subject, read\.hit !== null, got\);/.test(addr));
check("I10d a finder whose free allowance is used is skipped, not paid for", /if \(\(await used\(userId, f\.id\)\) >= f\.free\) continue;/.test(addr) && /\(await used\(userId, CHECKER\.id\)\) >= CHECKER\.free\) return null;/.test(io));
check("I10e a found address goes to the mailbox check, and one that doesn't exist is dropped", /const verdict = await checkOnce\(userId, c\.id, read\.hit\.email, until, out\);\s*if \(verdict === "invalid"\) \{[\s\S]{0,200}c = await update\(c\.id, tried\);\s*continue;/.test(addr));
check("I10f a checked guess is saved as a guess, never as their email", /emailGuess: email, emailGuessWhy:[^\n]*emailCheck: "valid"/.test(addr) && !/email: email\b/.test(addr));
check("I10g nothing is sent to a service that might answer after the step ends", /if \(Date\.now\(\) \+ FINDER_MS\[f\.id\] > until\) return \{ row: c, later: true \};/.test(addr) && /Date\.now\(\) \+ CHECK_MS > until/.test(io));
check("I10h the freight filing is read before a search is spent on who runs the company", inFill("await registry(userId, c)") > 0 && inFill("await registry(userId, c)") < inFill('kind: "leader"'));
const emailIo = read(EMAIL_IO);
const hosts = Array.from(new Set(Array.from((emailIo + read("src/lib/broker-email.ts")).matchAll(/https:\/\/([a-z0-9.-]+)/g)).map((m) => m[1]))).sort();
eq("I11 the only services an address is ever asked of", hosts, ["api.getprospect.com", "api.hunter.io", "api.prospeo.io", "api.quickemailverification.com", "data.transportation.gov", "gateway.datagma.net"]);
check("I11b keys are read in that one file, on the server, and never reach a page", /process\.env\[env\]/.test(emailIo) && !/process\.env/.test(read("src/lib/broker-email.ts")) && CLIENT.every((f) => !/API_KEY|process\.env/.test(read(f))) && !/"use client"/.test(emailIo));
check("I11c every service's free plan is the only one used: no key, nothing sent", /if \(!key\) return null;/.test(emailIo) && (emailIo.match(/if \(!key\) return null;/g) ?? []).length === 2);
check("I12 every answer has somewhere to be kept, once", /@@unique\(\[userId, service, subject\]\)/.test(model("BrokerLookup")) && /charged\s+Boolean/.test(model("BrokerLookup")));
check("I12b the Find emails button can finish addresses without a search", /export async function stepBrokerEmails\(/.test(io) && !/searchOnce|budget/.test(io.slice(io.indexOf("export async function stepBrokerEmails("), io.indexOf("export async function brokerCsv("))));

check("F6 a query is looked up before it is sent", /brokerSearch\.findUnique\([\s\S]{0,200}userId_query[\s\S]{0,400}searchWeb\(/.test(io));
check("F6b and searchWeb is called nowhere else", (io.match(/searchWeb\(/g) ?? []).length === 1);
check("F6c companies already on file are skipped, not overwritten", /brokerCompany\.createMany\(\{[^}]*skipDuplicates: true/.test(io));
check("F6d a second row with the same domain is turned away", /isRepeat\(e\)[\s\S]{0,300}dropReason: "repeat"/.test(io));
check("F6e clearing stamps the row", /deletedAt: cleared \? new Date\(\) : null/.test(io));
check("F6f every step is stamped so it is done once", ["siteSearchedAt: new Date()", "scannedAt: new Date()", "leaderSearchedAt: new Date()", "addressScanAt: new Date()", "registryAt: new Date()"].every((s) => io.includes(s)));
check("F6h their own site is read before a search is spent on who runs it", io.indexOf("await readSite(") > 0 && io.indexOf("await readSite(") < io.indexOf("leaderQuery(c)") && /if \(!c\.leaderName && !c\.leaderSearchedAt\)/.test(io));
check("F6i a name from their own site outranks one from a search", /const leader = facts\.leader \?\? fromSearch;/.test(io));
check("F6o a site that isn't theirs gives way to the next one among the same results, and no search is spent", /if \(!theirs\) \{[\s\S]{0,1700}return \{ id: c\.id, ready: false \};[\s\S]{0,300}await save\(\{ scannedAt: new Date\(\), domain: null \}\);\s+return leaveOut\("noSite"\);/.test(io) && !/searchOnce|budget/.test(io.slice(io.indexOf("if (!theirs) {"), io.indexOf('return leaveOut("noSite");', io.indexOf("if (!theirs) {")))));
check("F6q …the boss the wrong site named goes with it, and a Canadian site is passed over", /if \(inCanada\(\{ country: c\.country, domain: host \}\)\) continue;\s+const who = leaderFromResults\(results\.filter\(/.test(io) && /websiteHow: how, domain: host, leaderName: who\?\.name \?\? null/.test(io));
check("F6p a finder's answer that could be a coworker's address is a miss", /if \(someoneElses\(read\.hit\.email, leader, c\.people\)\) \{\s+c = await update\(c\.id, tried\);\s+continue;/.test(io));
check("F6n a company with no owner and no email is left out, and the list goes on", /if \(!c\.leaderName && !c\.email\) return leaveOut\("noOwner"\);\s+await save\(\{ hook:/.test(io));
check("F6j a run is only carried on when it is the same list, asked for today; any other is ended and what it found is kept", /going\.find\(\(r\) => r\.lane === lane && r\.target === target && isToday\(r\)\)/.test(io) && /data: \{ status: "done" \} \}\);\s+return view\(await prisma\.brokerRun\.create/.test(io) && /return isToday\(run\) \? last : \{ \.\.\.last, running: false \};/.test(io));
check("F6k one slow mail server can't hold up a whole list", /if \(found\.later && !row\.scannedAt\) return \{ id: c\.id, ready: false \};/.test(io));
{
  const card = read("src/app/(dashboard)/broker/broker-generator.tsx");
  check("F6l opening the page never starts a search, and one that is going can be stopped", /useState<"stopped" \| "stuck" \| null>\("stopped"\)/.test(card) && /const runningId = run\?\.running && !paused \? run\.id : null;/.test(card) && /\{paused \? "Keep looking" : "Stop"\}/.test(card));
  check("F6m a finished search leaves nothing on the page", /\{run && \(run\.running \|\| \(run\.note && !paused\)\) && \(/.test(card) && !/Left out|Searches used/.test(card));
}
check("F6g a run's searches are capped", /searchCap\(run\.target\)/.test(io) && /run\.searches \+ spent < cap/.test(io));
for (const url of ["https://www.linkedin.com/company/example", "https://linkedin.com/in/jo", "http://ca.linkedin.com/company/x", "not a url"]) check(`F7 ${url} may not be fetched`, !mayFetch(url));
check("F7b any other site may", mayFetch("https://exampleitgroup.com/") && mayFetch("https://notlinkedin.com/"));
check("F7c every page Broker reads goes through that check", /scanSitePages\(website, name, mayFetch,/.test(io) && /\.filter\(mayFetch\)/.test(io) && /if \(!mayFetch\(website\)\) return/.test(io));
check("F7d and the scanner asks before it fetches", /allow\(url\) \? await fetchWebsitePage\(/.test(read("src/lib/lead-io.ts")));
check("F7e LinkedIn addresses are only ever built or labelled, never requested", !/fetch[A-Za-z]*\([^)]*linkedin/i.test(io + pure));
eq("F7f LinkedIn links are recognised, not followed", [linkedinCompanyUrl("https://www.linkedin.com/company/Example-IT/about/"), linkedinCompanyUrl("https://www.linkedin.com/in/jo"), linkedinCompanyUrl("https://exampleitgroup.com/company/x")], [
  "https://www.linkedin.com/company/example-it", null, null,
]);
check("F8 Broker has its own place in the sidebar", /id: "broker", label: "Broker", icon: Handshake, href: "\/broker"/.test(read("src/components/dashboard/Sidebar.tsx")));
// The leads page is gone (owner ruling, 2026-12-23: "since we have the
// pipeline just remove these pages, the pipeline does the job. for all").
// The pipeline is the only place a company is listed, so the rules the table
// kept are held there: a guess is never shown as an address.
const pipelineIo = read("src/lib/pipeline-io.ts");
const finder = read("src/app/(dashboard)/broker/broker-generator.tsx");
check("F9 a guess never reaches the page: only a found address becomes the Email step", /const found = mail\.as === "theirs" \? mail\.email : null;/.test(pipelineIo) && /email: found,/.test(pipelineIo));
check("F9b what a row says about its address comes from one rule, never straight off the row", /const mail = emailStanding\(c\);/.test(pipelineIo) && !/email: c\.email\b|email: c\.emailGuess/.test(pipelineIo));
check("F9c the pipeline lists each company with its contact and email", /columns: \["Company", "Contact", "Email"\]/.test(read("src/lib/pipeline.ts")));
check("F10 there is no separate leads page", !existsSync("src/app/(dashboard)/broker/leads"));
check("F10b a list only shows its own companies, and never a cleared one", /where: \{ userId, runId, deletedAt: null \}/.test(io));
check("F10c the find page hands its companies to the pipeline under it, and opens no other page", !/\/broker\/leads|Open leads|All leads|target="_blank"/.test(finder) && /return router\.refresh\(\);/.test(finder) && /<PipelinePreview view=\{pipeline\} href="\/broker\/pipeline"/.test(read("src/app/(dashboard)/broker/page.tsx")));

// ── J: the messages ─────────────────────────────────────────────────────────
{
  /** Made up, and laid out like the real one, which is only in the database. */
  const BOTTOM = ["Jo Example", "12½ Example St Unit 5, Toronto ON", "555-555-0100", 'Yes, this is a cold sales email. Reply "no" and I won\'t email you again.'];
  const mine: Messages = { ...STARTING_MESSAGES, footer: BOTTOM.join("\n"), inboxA: "jo@one.example", inboxB: "jo@two.example" };
  const it: Recipient = { owner: "Dana Smith", founded: null, freight: false, email: "dana+hi@acme.example", href: "https://www.linkedin.com/in/example", emailed: true };
  const nobody: Recipient = { ...it, owner: null };
  const hauler: Recipient = { ...it, freight: true, founded: 1998 };
  const about = "You guys have been around since 1998, so you've gotta have a ton of that sitting there.";
  const starting = (["itSubject", "itEmail", "itAccepted", "itDay7", "freightSubject", "freightEmail"] as const).map((k) => mine[k]);

  eq("J1 the first word of the name, without a title", ["Dana Smith", "Dr. Dana Smith", "Mr Dana Smith", "Dr.Dana Smith", "Prof. Dr. Dana Smith", "\"Dana\" Smith", "Jean-Luc Roy", "Élodie Roy", "Drew Park", "Dr.", "  ", "", null].map(firstNameOf), ["Dana", "Dana", "Dana", "Dana", "Dana", "Dana", "Jean-Luc", "Élodie", "Drew", null, null, null, null]);
  eq("J1b an initial or a rank is never how a message opens", ["J. Robert Smith", "A.J. Green", "A.j. Green", "J. Smith", "J. R. Smith", "Capt. John Smith", "Dr. Lopez", "Bo Lee", "AJ Green", "St.John Roy", "Hon Lee", "Hon. Jane Roe", "E. Smith Jr.", "R. Van Dyke", "T. De Leon", "L. St. John", "Van Morris", "Sam Smith III", "Sam Jr."].map(firstNameOf), ["Robert", "AJ", "AJ", null, null, "John", null, "Bo", "AJ", "St.John", "Hon", "Jane", null, null, null, null, "Van", "Sam", "Sam"]);
  eq("J2 with an owner", [emailTo(it, mine).subject, emailTo(it, mine).body.split("\n")[0], fillMessage(mine.itAccepted, it).split("\n")[0], fillMessage(mine.itDay7, it).slice(0, 25)], ["LinkedIn + your old tickets", "Dana, I'm adding you on LinkedIn too so you know I'm not a bot. I'm the dude in the suit.", "Appreciate the add, Dana. I emailed you too, it's probably in spam lol.", "Dana, last one from me lo"]);
  eq("J3 with none: Hey at the start, and anywhere else it goes with the comma before it", [emailTo(nobody, mine).body.slice(0, 21), fillMessage(mine.itAccepted, nobody).split("\n")[0], fillMessage(mine.itDay7, nobody).slice(0, 24)], ["Hey, I'm adding you o", "Appreciate the add. I emailed you too, it's probably in spam lol.", "Hey, last one from me lo"]);
  eq("J3b …in any place it can be typed", ["Hi {First name}, quick one", "Hi, {first name}!", "One.\n\n{First name}, two?", "{ First Name } yo"].map((x) => fillMessage(x, nobody)), ["Hi, quick one", "Hi!", "One.\n\nTwo?", "Hey yo"]);
  eq("J4 freight with the year", emailTo(hauler, mine).body.split("\n\n").slice(0, 3), ["Dana, do you want to get paid for your old emails and load notes? AI companies are buying that stuff to train on.", about, "Freight is perfect for it. Every load is a pile of emails and something always goes wrong."]);
  eq("J4b …and without it the line is gone, with no gap", emailTo({ ...hauler, founded: null }, mine).body, emailTo(hauler, mine).body.replace(`${about}\n\n`, ""));
  eq("J4c …wherever it stands", ["A\n{Line about them}\nB", "A\n{Line about them}\n\nB", "A\n\n{Line about them}", "{Line about them}\n\nB", "A. {Line about them} B", "{Line about them} B"].map((x) => fillMessage(x, it)), ["A\nB", "A\n\nB", "A", "B", "A. B", "B"]);
  check("J4d no gap is ever left in any of the starting texts", [it, nobody, hauler, { ...hauler, founded: null, owner: null }].every((to) => starting.every((x) => !/\n{3,}|  | ,|^\s|\s$/.test(fillMessage(x, to)))));
  const wild = ["{First name}", "{Frist name}, hi", "a { b", "} c {", "{{First name}}", "{city} {First name}", "{Line about them}", "{\nFirst name}"];
  check("J5 nothing opens with a { or } still in it, whatever was typed or the name holds", [it, nobody, hauler, { ...it, owner: "{Dana} {x}" }].every((to) => [...starting, ...wild].every((x) => !/[{}]/.test(fillMessage(x, to)))));
  eq("J5b a text with any other word in { } isn't saved", [checkMessages({ ...mine, itEmail: "Hi {city}" }), checkMessages({ ...mine, footer: " " }), checkMessages({ ...mine, inboxB: "jo" }), checkMessages(mine)], ["Only {First name} and {Line about them} can be in { }.", "Every box needs some text.", "Both inboxes need to be an email address.", mine]);

  {
    const { subject, body } = emailTo({ ...hauler, freight: false }, mine);
    const url = new URL(gmailUrl(mine.inboxB, it.email ?? "", subject, body));
    const got = (k: string) => url.searchParams.get(k);
    eq("J6 the Gmail link opens a new message from that inbox, to that address", [url.origin + url.pathname, got("authuser"), got("view"), got("fs"), got("to"), got("su")], ["https://mail.google.com/mail/", "jo@two.example", "cm", "1", "dana+hi@acme.example", "LinkedIn + your old tickets"]);
    check("J6b every line break and the ½ come through", got("body") === body && body.includes("\n\n") && body.endsWith(BOTTOM.join("\n")) && url.href.includes("%C2%BD") && url.href.includes("%0A%0A"));
    const links = [it, nobody, hauler, { ...hauler, founded: null }].map((to) => clickFor("email", to, mine, mine.inboxA).open ?? "");
    check("J6e the + in the subject is sent as a +, never read as a space", links.slice(0, 2).every((l) => l.includes("&su=LinkedIn%20%2B%20your%20old%20tickets&") && new URL(l).searchParams.get("su") === "LinkedIn + your old tickets"));
    eq("J6f the email itself ends in all four lines, IT and freight, with an owner or without", links.map((l) => new URL(l).searchParams.get("body")?.split("\n").slice(-5)), links.map(() => ["", ...BOTTOM]));
    check("J6c nothing in the link is left unencoded", !/[\s"<>½]/.test(gmailUrl(mine.inboxA, "a&b@x.example", "50% & more? #1", body)) && new URL(gmailUrl(mine.inboxA, "a&b@x.example", "50% & more? #1", body)).searchParams.get("su") === "50% & more? #1");
    check("J6d the longest email still fits in a link", gmailUrl(mine.inboxA, it.email ?? "", "s".repeat(150), "It's a word. ".repeat(190)).length < 8000);
  }

  {
    const day = "2027-01-02";
    const sent = Array.from({ length: 23 }, (_, i) => ({ from: i < 20 ? mine.inboxA : mine.inboxB, day }));
    const counts = (...a: Parameters<typeof inboxesOf>) => inboxesOf(...a).map((x) => [x.address, x.sent]);
    eq("J7 he picks the inbox, and sees how many each has sent today", [counts(mine, sent, day), counts(mine, sent.slice(1), day), PER_INBOX], [[[mine.inboxA, 20], [mine.inboxB, 3]], [[mine.inboxA, 19], [mine.inboxB, 3]], 20]);
    eq("J7b both start at 0 the next day, a changed inbox starts at 0, and there is none before they are filled in", [counts(mine, sent, "2027-01-03"), counts({ ...mine, inboxB: "new@two.example" }, sent, day), counts(STARTING_MESSAGES, sent, day)], [[[mine.inboxA, 0], [mine.inboxB, 0]], [[mine.inboxA, 20], ["new@two.example", 0]], []]);
    const cells = read("src/components/pipeline/BoxCells.tsx");
    const sheet = read("src/components/pipeline/PipelineSheet.tsx");
    check("J7c an email always asks first, and nothing opens until an inbox is picked", /if \(does === "email" && !clickFor\([^;]*\.stop\) return setAsking\(/.test(sheet) && /onPick=\{sendFrom\}/.test(sheet));
    check("J7d an inbox that has sent its emails for the day can't be picked", /const full = sent >= PER_INBOX;/.test(cells) && /disabled=\{full \|\| picked\}/.test(cells));
    check("J7f the company is read again when he picks: an address that changed meanwhile is never written to", /const row = asking && view\.rows\.find\(\(r\) => r\.id === asking\.row\.id\);/.test(sheet) && /row\.kept\?\.to\.email !== asking\.row\.kept\?\.to\.email\) return void toast\.error/.test(sheet));
    check("J7e an email undone isn't counted", /where: \{ userId, channel: channelId, deletedAt: null \}, orderBy[^]*inboxes: inboxesOf\(messages, events\./.test(read("src/lib/pipeline-io.ts")));
  }

  const click = (...a: Parameters<typeof clickFor>) => {
    const c = clickFor(...a);
    return [c.open?.split("?")[0] ?? null, c.copy?.slice(0, 20) ?? null, c.tick];
  };
  const link = it.href;
  eq("J8 what one click does, with an owner", (["email", "request", "message", "day7"] as const).map((d) => click(d, it, mine, mine.inboxA)), [["https://mail.google.com/mail/", null, true], [link, null, true], [link, "Appreciate the add, ", true], [link, "Dana, last one from ", true]]);
  eq("J8j the short message names the inbox the email opened from", [mine.inboxA, mine.inboxB].map((inbox) => { const c = clickFor("email", it, mine, inbox); return [c.said, new URL(c.open ?? "").searchParams.get("authuser")]; }), ["jo@one.example", "jo@two.example"].map((x) => [`email opened from ${x}, press Send in Gmail`, x]));
  eq("J8b with none found LinkedIn only opens the search, and ticks nothing", (["request", "message", "day7"] as const).map((d) => click(d, nobody, mine, mine.inboxA)[2]), [false, false, false]);
  eq("J8c …but the email still goes", click("email", nobody, mine, mine.inboxA)[2], true);
  eq("J8d a guess, no address, or no inbox yet: nothing opens and nothing is ticked", [clickFor("guess", it, mine, mine.inboxA), clickFor("email", { ...it, email: null }, mine, mine.inboxA), clickFor("email", it, STARTING_MESSAGES, "")].map((c) => [c.open, c.copy, c.tick, Boolean(c.stop)]), Array.from({ length: 3 }, () => [null, null, false, true]));
  eq("J8f someone never emailed is never told they were, with a name or without", [{ ...it, emailed: false }, { ...nobody, emailed: false }, it].map((to) => clickFor("message", to, mine, mine.inboxA).copy?.split("\n").slice(0, 3)), ["Appreciate the add, Dana.", "Appreciate the add.", "Appreciate the add, Dana. I emailed you too, it's probably in spam lol."].map((x) => [x, "", "Short version: do you have a client with 30+ employees that would want to get paid for their old company data? AI companies are buying it."]));
  eq("J8h …however he words it", ["Hi. I emailed you too. It's probably in spam lol. Yo?", "Hi. I emailed you too... it's in spam lol. Yo?", "Hi.\n\nI've emailed you too.\n\nYo?", "Hi. Sent you an email too! Yo?", "Hi! I emailed you too \uD83D\uDE02 Yo?", "Hi. Check your spam. Yo?"].map((itAccepted) => clickFor("message", { ...it, emailed: false }, { ...mine, itAccepted }, mine.inboxA).copy), ["Hi. Yo?", "Hi. Yo?", "Hi.\n\nYo?", "Hi. Yo?", "Hi! Yo?", "Hi. Check your spam. Yo?"]);
  eq("J8i with nothing at the bottom no email opens, IT or freight, and it says what to do", ["", " \n "].flatMap((footer) => [it, hauler].map((to) => clickFor("email", to, { ...mine, footer }, mine.inboxA))), Array.from({ length: 4 }, () => ({ open: null, copy: null, tick: false, from: null, said: "", stop: "Add the bottom of your email first" })));
  check("J8g with no owner each click says it wasn't ticked, and how to", (["request", "message", "day7"] as const).every((d) => /tick (Request sent|it) in the stage menu$/.test(clickFor(d, nobody, mine, mine.inboxA).said) && /in the stage menu$/.test(hintFor(d, nobody))));
  check("J8e a request copies no note", clickFor("request", it, mine, mine.inboxA).copy === null && hintFor("request", nobody).startsWith("No owner was found"));

  const pureText = read("src/lib/broker-messages.ts");
  const route = read("src/app/api/broker/messages/route.ts");
  const card = read("src/app/(dashboard)/broker/messages.tsx");
  check("J9 the messages are pure words: no database, no network, no AI, and nothing that sends", !/prisma|\bfetch\(|process\.env|openai|anthropic|nodemailer|googleapis|gmail\.send/i.test(pureText));
  check("J9b they are saved per signed-in user, in their own table", /getServerSession\(authOptions\)/.test(route) && /status: 401/.test(route) && /saveBrokerMessages\(session\.user\.id, messages\)/.test(route) && /prisma\.brokerMessages\.upsert\(\{ where: \{ userId \}/.test(read("src/lib/broker-messages-io.ts")));
  check("J9c they are at the bottom of the Broker page, for IT and for freight", /<PipelinePreview [^]*\{messages && <BrokerMessages messages=\{messages\} \/>\}\s+<\/div>/.test(read("src/app/(dashboard)/broker/page.tsx")) && /"IT owners"[^]*"Freight owners"/.test(card) && /The day 3 and day 7 emails go out by themselves\./.test(card));
  const migration = read("prisma/migrations/20270101220000_broker_messages/migration.sql");
  check("J9f a pipeline open in another tab takes the new texts", /localStorage\.setItem\("broker-messages"/.test(card) && /e\.key === "broker-messages" && router\.refresh\(\)/.test(read("src/components/pipeline/PipelineSheet.tsx")));
  check("J9d the migration only adds", !/\b(DROP|DELETE FROM|TRUNCATE|UPDATE "|ALTER COLUMN|RENAME)\b/.test(migration) && /CREATE TABLE "BrokerMessages"/.test(migration));
  check("J9e no real inbox, street address or phone number is in this public code", !/\d{3}[-. ]\d{3}[-. ]\d{4}/.test(pureText) && STARTING_MESSAGES.footer === "" && STARTING_MESSAGES.inboxA === "" && STARTING_MESSAGES.inboxB === "");
}

// ── K: Canada ───────────────────────────────────────────────────────────────
{
  const hq = (place: string) => dropped(result("Example IT Group", `51-200 employees. Headquarters: ${place}. Type: Privately Held. Managed IT services.`));
  eq("K1 a company whose headquarters are in Canada is never added", ["Toronto, Ontario", "Calgary, AB", "Montreal, Quebec", "Canada"].map(hq), ["canada", "canada", "canada", "canada"]);
  eq("K1b …and one in California still is", ["San Diego, CA", "Los Angeles, California", "Ontario, California"].map(hq), [null, null, null]);
  eq("K2 in Canada by its headquarters or by a .ca site, and nothing else", [{ country: "CA", domain: "example.com" }, { country: "US", domain: "example.ca" }, { country: "US", domain: "example.com" }, { country: "US", domain: "exampleca.com" }, { country: "US", domain: null }].map(inCanada), [true, true, false, false, false]);
  const io = read("src/lib/broker-io.ts");
  const fill = io.slice(io.indexOf("async function fill("), io.indexOf("// 3. Their site names nobody"));
  check("K3 one that only turns out to be there is left out: on file already, by its site, or by its federal filing", (fill.match(/if \(inCanada\(c\)\) return leaveOut\("canada"\);/g) ?? []).length === 2 && fill.indexOf("inCanada(c)") < fill.indexOf("guessSite(c") && /isProvince\(filing\.state\)\) return leaveOut\("canada"\);/.test(fill));

  const day = "2027-01-02";
  const at = (kind: string, via: Via | null, newStage = ""): PastAction => ({ id: `${kind}-${via}`, kind, text: "", newStage, via, createdAt: new Date(`${day}T17:00:00Z`) });
  const lead = (canada: boolean, freight = false) => ({ reach: { href: "https://www.linkedin.com/in/example", email: "dana@example.ca", guess: null, dm: null, followUpDm: null } as Reach, mail: { email: "dana@example.ca", as: "found", says: null } as Mail, who: { canada, freight } });
  /** What the pipeline works out for one company, the way it does it. */
  const stand = (canada: boolean, freight: boolean, past: PastAction[]) => {
    const w = replay(past, day);
    const l = offLimits(lead(canada, freight), w.wrote);
    const found = Boolean(l.reach.email);
    const next = nextOf(w, day, found, freight);
    const box = boxesOf(w, day, Boolean(l.mail.email), found, freight).email;
    return { stage: stageNow(w), next: next.next, does: nextDoes(w, next, found, day), box: box && (box.does ?? "only ticks"), copies: actionFor(CHANNELS.broker, next.next, l.reach, next.via).copy, says: l.mail.as };
  };
  const pasts: [string, PastAction[]][] = [["new", []], ["request sent", [at("request", "linkedin")]], ["accepted", [at("request", "linkedin"), at("connected", "linkedin")]], ["messaged", [at("request", "linkedin"), at("connected", "linkedin"), at("message", "linkedin")]]];
  const all = pasts.flatMap(([, p]) => [false, true].map((f) => stand(true, f, p)));
  check("K4 at every stage, a company in Canada is never offered Email, has no Email box to click, and its address is never copied", all.every((s) => s.next !== "email" && s.does !== "email" && s.box === null && s.copies === null && s.says === "canada"));
  eq("K4b …it keeps its stage and its LinkedIn steps", pasts.map(([, p]) => [stand(true, false, p).stage, stand(true, false, p).next]), [["new", "connect"], ["request", "check"], ["connected", "message"], ["messaged", "follow_up"]]);
  eq("K4c …and the same one in the US is emailed as before", [stand(false, false, pasts[1][1]), stand(false, true, [])].map((s) => [s.next, s.does, s.box]), [["email", "email", "email"], ["email", "email", "email"]]);
  eq("K5 once they have written, they can be answered by email", [stand(true, false, [at("request", "linkedin"), at("stage", null, "replied")]).says, stand(true, false, [at("message", "email"), at("stage", null, "replied")]).copies], ["found", "dana@example.ca"]);
  eq("K6 one emailed before this keeps its history", [stand(true, false, [at("message", "email")]).stage, stand(true, false, [at("message", "email")]).box], ["messaged", "only ticks"]);
  const pio = read("src/lib/pipeline-io.ts");
  const cells = read("src/components/pipeline/BoxCells.tsx");
  check("K7 it says so in the address, the Email box, the menu, and where Email would have been the next step", NO_EMAIL === "Canada, don't email" && (cells.match(/=== "canada" \? NO_EMAIL/g) ?? []).length === 3 && /r\.next === NONE \? NO_EMAIL/.test(pio));
  check("K7b the server works it out the same way for the page and for a click", /canada: inCanada\(c\)/.test(pio) && /s = offLimits\(s, worked\.wrote\);/.test(pio) && /const found = Boolean\(lead\.reach\.email\) && !lead\.who\?\.canada;/.test(pio) && /email: null \} : boxes/.test(pio));
}

(async () => {
  // The scan itself, over made-up pages: a site that links out to LinkedIn.
  const asked: string[] = [];
  const pages: Record<string, string> = {
    "https://exampleitgroup.com/": `<h1>Example IT Group</h1><a href="/contact">Contact</a><a href="/our-team/">Team</a><a href="https://www.linkedin.com/company/example-it-group">LinkedIn</a><a href="https://www.linkedin.com/in/jo-example">Jo</a>`,
    "https://exampleitgroup.com/contact": `<p>Write to jo.example@exampleitgroup.com or info@exampleitgroup.com</p>`,
    "https://exampleitgroup.com/our-team/": TEAM,
  };
  const fetchPage = async (url: string) => {
    if (!mayFetch(url)) return { html: "", text: "" };
    asked.push(url);
    const html = pages[url] ?? "";
    return { html, text: html.replace(/<[^>]+>/g, " ") };
  };
  const scan = await scanSiteWith("https://exampleitgroup.com/", "Example IT Group", fetchPage, extractOwnersRegex, 1000);
  check("F11 the scan reads their site and never asks LinkedIn for a page", asked.length === 3 && asked.every((u) => new URL(u).hostname === "exampleitgroup.com"), asked.join(", "));
  eq("F11b and finds the published addresses with their page", scan.emails, [
    { email: "jo.example@exampleitgroup.com", url: "https://exampleitgroup.com/contact" },
    { email: "info@exampleitgroup.com", url: "https://exampleitgroup.com/contact" },
  ]);
  asked.length = 0;
  await scanSiteWith("https://www.linkedin.com/company/example-it-group", "Example IT Group", fetchPage, extractOwnersRegex, 1000);
  eq("F11c pointed at LinkedIn, it fetches nothing", asked, []);

  console.log(`${passed} passed, ${failed.length} failed`);
  if (failed.length) {
    for (const f of failed) console.log(`  ✗ ${f}`);
    process.exit(1);
  }
})();
