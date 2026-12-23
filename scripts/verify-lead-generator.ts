// THE LEAD GENERATOR — three CSVs out of Outscraper, never a place twice per
// channel, never a cent the estimate did not quote.
//
//   node_modules/.bin/tsx scripts/verify-lead-generator.ts
//   npm run verify:leads
//
// Offline: no Outscraper, no Google, no Firecrawl, no OpenAI, no database. The
// engine (src/lib/lead-gen.ts) runs against an in-memory store fed by the
// SYNTHETIC responses in _fixtures/leads/outscraper.json, through the same
// LeadIO interface the routes hand it Prisma through.
//
//   A  the three CSVs: exact headers and order
//   B  calls rows: owner titles, website owners never, mobile-first sort, bands
//   C  company names cleaned for use inside an email
//   D  email choice: RECEIVING only, the owner's own first, the Source URL chain
//   E  LinkedIn: the profile, else the people-search fallback
//   F  targeting: Quebec out, calls Eastern-only, email/LinkedIn every zone
//   G  Maps pages: biggest first, deeper only under a full page, never twice
//   H  the estimate and the balance gate
//   I  the engine end to end: exactly N, the ledger, extras kept, resume, failure
//      — and a refused start or a failed task never strands a task already paid for
//   K  one lead, many listings: an address, a number, an owner never twice
//   L  a step stays bounded: every website page capped end to end, work side by side
//   J  source guards: the SDR flag, the key, the imports, the migrations
//
// Every assertion feeds one counter and the process exits non-zero on it.

import { readFileSync, readdirSync, statSync } from "fs";
import { join, relative, dirname, resolve } from "path";
import { extractOwnersRegex } from "../src/lib/owner-name";
import { METRO_TIMEZONES, metrosInRegions, REGIONS } from "../src/lib/call-timing";
import {
  CALLS_CSV_HEADERS,
  EMAIL_CSV_HEADERS,
  LINKEDIN_CSV_HEADERS,
  buildCallsCsv,
  cleanCompanyName,
  cleanWebsite,
  emailFileName,
  firstNameOf,
  linkedinSearchUrl,
  torontoDateKey,
  type CallsRow,
} from "../src/lib/lead-csv";
import {
  ALL_LOCALITIES,
  CALL_LOCALITIES,
  EASTERN_ZONES,
  MAX_EMAIL_TRIES,
  PAGE_SIZE,
  QUALIFY_YIELD,
  applyContacts,
  applyPatch,
  applySiteScan,
  applyValidation,
  buildRunFile,
  callsRowOf,
  compareCandidates,
  createWalker,
  emailCandidates,
  emailVerdict,
  isLikelyPersonName,
  estimateRun,
  initialRunState,
  isCandidate,
  isOwnerTitle,
  leadKey,
  linkedinProfileUrl,
  linkedinRowOf,
  linkedinVerdict,
  mapRecord,
  newCachedPlace,
  nextPages,
  parseRunState,
  parseSiteScan,
  regionOfLocality,
  resolveSourceUrl,
  scanSiteWith,
  searchQuery,
  siteScanFromPages,
  startDecision,
  stepRun,
  tallyCache,
  withDeadline,
  type Budget,
  type CachedPlace,
  type LeadChannel,
  type LeadIO,
  type PlaceRow,
  type RunState,
  type RunStatus,
  type SearchRow,
} from "../src/lib/lead-gen";

let pass = 0;
const failures: string[] = [];
const check = (name: string, cond: boolean, detail = "") => {
  if (cond) pass++;
  else failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
};
const eq = (name: string, a: unknown, b: unknown) =>
  check(name, JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const ROOT = join(__dirname, "..");
const read = (p: string): string => readFileSync(join(ROOT, p), "utf8");

/** RFC 4180 rows (quotes, doubled quotes, CRLF). */
function parseCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (q) {
      if (c === '"' && csv[i + 1] === '"') (cell += '"'), i++;
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") row.push(cell), (cell = "");
    else if (c === "\r" && csv[i + 1] === "\n") {
      row.push(cell), rows.push(row), (row = []), (cell = ""), i++;
    } else cell += c;
  }
  if (cell || row.length) row.push(cell), rows.push(row);
  return rows;
}

// A synthetic place, every enrichment empty, overridable.
const row = (id: string, over: Partial<PlaceRow> = {}): PlaceRow => ({
  googlePlaceId: id,
  locality: "New York, NY",
  name: `Fixture ${id}`,
  address: "1 Example Street",
  city: "New York",
  state: "NY",
  countryCode: "US",
  phone: "+1 212-555-0199",
  website: `https://${id}.example/`,
  domain: `${id}.example`,
  rating: 4.5,
  reviewCount: 50,
  businessStatus: "OPERATIONAL",
  timeZone: "America/New_York",
  category: "Roofing contractor",
  mapsUrl: null,
  ...over,
});
const place = (id: string, over: Partial<CachedPlace> = {}): CachedPlace => ({ ...newCachedPlace(row(id)), ...over });
const T = 1_800_000_000_000;

// ── A · The three CSVs: exact headers and order ─────────────────────────────
{
  eq("A1 calls headers", [...CALLS_CSV_HEADERS], [
    "First Name", "Last Name", "Business Name", "Phone", "Phone Type", "Email", "Address", "City", "State",
    "Website", "Industry", "Rating", "Reviews", "Review Band", "Tags",
  ]);
  eq("A2 linkedin headers", [...LINKEDIN_CSV_HEADERS], ["Owner Name", "Title", "Business Name", "City", "State", "LinkedIn URL"]);
  eq("A3 email headers", [...EMAIL_CSV_HEADERS], ["Email", "First Name", "Company Name", "City", "State", "Website", "Reviews", "Source URL"]);

  const p = place("hdr");
  const calls = buildRunFile("calls", [p], "2026-10-28", null);
  eq("A4a the calls file opens on exactly the calls header row", parseCsv(calls.csv)[0], [...CALLS_CSV_HEADERS]);
  eq("A4b calls file name", calls.fileName, "calls-2026-10-28.csv");
  const li = buildRunFile("linkedin", [place("hdr", { ownerName: "Ana Ruiz", ownerSource: "website" })], "2026-10-28", null);
  eq("A5a the linkedin file opens on exactly its header row", parseCsv(li.csv)[0], [...LINKEDIN_CSV_HEADERS]);
  eq("A5b linkedin file name", li.fileName, "linkedin-2026-10-28.csv");
  const em = buildRunFile("email", [place("hdr", {
    contactsAt: T,
    emails: [{ email: "info@hdr.example", source: "https://hdr.example/contact", fromOwner: false, sourceUrl: null, status: "RECEIVING", validatedAt: T }],
  })], "2026-10-28", 3);
  eq("A6a the email file opens on exactly its header row", parseCsv(em.csv)[0], [...EMAIL_CSV_HEADERS]);
  eq("A6b email batch file name carries the batch number", em.fileName, "email-batch-2026-10-28-3.csv");
  eq("A6c batch numbers start at 1", emailFileName("2026-10-28", 0), "email-batch-2026-10-28-1.csv");
  check("A7 CRLF line endings, one per row", calls.csv.endsWith("\r\n") && calls.csv.split("\r\n").length === 3);
  eq("A8 dates are Toronto's: 03:30 UTC on Oct 29 is still Oct 28 in Toronto", torontoDateKey(new Date("2026-10-29T03:30:00Z")), "2026-10-28");
}

// ── B · Calls rows ──────────────────────────────────────────────────────────
{
  for (const t of ["Owner", "owner", "Co-Owner", "Founder", "President", "CEO", "President & CEO", "Founder and Chief Executive Officer"]) {
    check(`B1 "${t}" is an owner title`, isOwnerTitle(t));
  }
  for (const t of ["Manager", "Office Manager", "Estimator", "Vice President", "Assistant to the President", "Sales", "", null]) {
    check(`B2 "${t}" is NOT an owner title`, !isOwnerTitle(t as string | null));
  }

  // First/Last come only from an Outscraper contact with an owner title.
  const contacts = (people: unknown[]) => ({ contacts: people, emails: [], socials: {} });
  const owner = applyPatch(place("own"), applyContacts(place("own"), contacts([{ full_name: "jane doe", title: "Owner" }]), T));
  eq("B3 an Outscraper owner reaches the calls row (name cased)", callsRowOf(owner).ownerName, "Jane Doe");
  const mgr = applyPatch(place("mgr"), applyContacts(place("mgr"), contacts([{ full_name: "Sue Park", title: "Office Manager" }]), T));
  eq("B4 a manager does not", callsRowOf(mgr).ownerName, null);
  const est = applyPatch(place("est"), applyContacts(place("est"), contacts([{ full_name: "Bob Stone", title: "Estimator" }]), T));
  eq("B5 an estimator does not", callsRowOf(est).ownerName, null);
  const web = applyPatch(place("web"), applySiteScan(place("web"), { emails: [], owner: "Carl Rivers", pages: [] }, T));
  eq("B6a a website-scan owner is stored …", [web.ownerName, web.ownerSource], ["Carl Rivers", "website"]);
  eq("B6b … but NEVER reaches the calls row", callsRowOf(web).ownerName, null);
  const webCsv = parseCsv(buildCallsCsv([callsRowOf(web)]));
  eq("B6c so First and Last Name stay blank", [webCsv[1][0], webCsv[1][1]], ["", ""]);
  const fields = applyPatch(place("fld"), applyContacts(place("fld"), contacts([{ name: "Ann Lee", position: "President & CEO" }]), T));
  eq("B7 contact fields read defensively (name / position)", [fields.ownerName, fields.ownerTitle], ["Ann Lee", "President & CEO"]);
  const split = applyPatch(place("spl"), applyContacts(place("spl"), contacts([{ first_name: "Tom", last_name: "Hill", job_title: "Founder" }]), T));
  eq("B8 first_name + last_name / job_title", [split.ownerName, split.ownerTitle], ["Tom Hill", "Founder"]);
  eq("B9 contacts: [] is the normal case — no owner, no throw", applyPatch(place("e"), applyContacts(place("e"), { contacts: [] }, T)).ownerName, null);

  const r = (id: string, phoneType: CallsRow["phoneType"], reviewCount: number, rating = 4.5): CallsRow => ({
    googlePlaceId: id, ownerName: null, name: id, phone: "(212) 555-0100", phoneType, email: null,
    address: null, city: "New York", state: "NY", website: null, rating, reviewCount,
  });
  const sorted = parseCsv(buildCallsCsv([
    r("landline-900", "landline", 900), r("mobile-10", "mobile", 10), r("unknown-300", null, 300),
    r("voip-300-high", "voip", 300, 4.9), r("mobile-80", "mobile", 80), r("b-tie", "landline", 50), r("a-tie", "landline", 50),
  ])).slice(1).map((x) => x[2]);
  eq("B10 mobile first, then most reviews, then rating, then place id", sorted,
    ["mobile-80", "mobile-10", "landline-900", "voip-300-high", "unknown-300", "a-tie", "b-tie"]);

  const one = parseCsv(buildCallsCsv([{ ...r("x", "voip", 75), ownerName: "Mary Anne Smith", email: "m@x.example", website: "https://x.example" }]))[1];
  const col = (h: string) => one[CALLS_CSV_HEADERS.indexOf(h as (typeof CALLS_CSV_HEADERS)[number])];
  eq("B11 phone normalised to E.164 (no apostrophe)", col("Phone"), "+12125550100");
  eq("B12 First / Last split", [col("First Name"), col("Last Name")], ["Mary", "Anne Smith"]);
  eq("B13 Industry is always Roofing", col("Industry"), "Roofing");
  eq("B14 Tags is always cold-call, and last", [col("Tags"), one[one.length - 1]], ["cold-call", "cold-call"]);
  eq("B15 phone type as given", col("Phone Type"), "voip");
  const bands = parseCsv(buildCallsCsv([r("a", "mobile", 5), r("b", "mobile", 24), r("c", "mobile", 25), r("d", "mobile", 74), r("e", "mobile", 75)]))
    .slice(1).map((x) => x[CALLS_CSV_HEADERS.indexOf("Review Band")]);
  eq("B16 review bands at every boundary", bands, ["75+", "25-74", "25-74", "5-24", "5-24"]);
  eq("B17 unknown phone type is blank", callsRowOf(place("u", { phoneType: "unknown" })).phoneType, null);
  const evil = parseCsv(buildCallsCsv([{ ...r("=HYPERLINK(1)", "mobile", 9), name: "=HYPERLINK(1)" }]))[1][2];
  eq("B18 a name starting with = is formula-neutralised", evil, "'=HYPERLINK(1)");
}

// ── C · Company names inside an email ───────────────────────────────────────
{
  const cases: [string, string][] = [
    ["Smith Roofing LLC - Toronto", "Smith Roofing"],
    ["ABC Roofing Inc. | Since 1990", "ABC Roofing"],
    ["Toronto Roofing Co.", "Toronto Roofing"],
    ["Peak Roofing Ltd.", "Peak Roofing"],
    ["Summit Roofing Corp", "Summit Roofing"],
    ["Apex Roofing, L.L.C.", "Apex Roofing"],
    ["North Roofing llc", "North Roofing"],
    ["Acme Co. Inc.", "Acme"],
    ["Ridge Roofing – Toronto's best", "Ridge Roofing"],
    ["Crown Roofing — GTA", "Crown Roofing"],
    ["Co-op Roofing", "Co-op Roofing"],
    ["Incline Roofing", "Incline Roofing"],
    ["Coastal Roofing Company", "Coastal Roofing Company"],
    ["  Spaced   Roofing  ", "Spaced Roofing"],
    ["LLC", "LLC"],
  ];
  for (const [raw, want] of cases) eq(`C "${raw}"`, cleanCompanyName(raw), want);
}

// ── C' · Website cleaning (Outscraper encodes some query strings into the path)
{
  const cases: [string | null, string][] = [
    ["https://www.fx-roof-80.example/%3Futm_medium%3Dorganic%26utm_source%3Dgoogle%26utm_campaign%3Dgmb_ny", "https://www.fx-roof-80.example/"],
    ["https://fx-roof-81.example/%3Futm_source%3Dgbp", "https://fx-roof-81.example/"],
    ["https://roof.example/?utm_source=gbp&page=2", "https://roof.example/?page=2"],
    ["https://roof.example/contact?gclid=abc", "https://roof.example/contact"],
    ["https://roof.example/locations/nyc/", "https://roof.example/locations/nyc/"],
    ["http://www.fx-roof-82.example/", "http://www.fx-roof-82.example/"],
    ["https://roof.example/%3Fid%3D7", "https://roof.example/?id=7"],
    ["", ""],
    [null, ""],
  ];
  for (const [raw, want] of cases) eq(`C' "${raw}"`, cleanWebsite(raw), want);
  const row = { googlePlaceId: "p", name: "N", phone: null, phoneType: null, email: null, address: null, city: null, state: null,
    website: "https://fx-roof-81.example/%3Futm_source%3Dgbp", rating: null, reviewCount: 10, ownerName: null } as unknown as CallsRow;
  check("C' calls CSV writes the cleaned website", buildCallsCsv([row]).includes(",https://fx-roof-81.example/,") && !buildCallsCsv([row]).includes("%3F"));
}

// ── D · Email choice ─────────────────────────────────────────────────────────
{
  const e = (email: string, source: string | null, status: string | null = null, fromOwner = false) =>
    ({ email, source, fromOwner, sourceUrl: null, status, validatedAt: status ? T : null });
  const base = { contactsAt: T, siteScanAt: T, siteScan: { emails: [], owner: null, pages: [] } };

  // Owner's own first, then the business domain, then anything else.
  const order = emailCandidates({
    ownerName: "John Smith",
    domain: "smithroof.example",
    emails: [e("x@gmail.example", null), e("info@smithroof.example", null), e("johnsmith@smithroof.example", null), e("boss@other.example", null, null, true)],
  }).map((x) => x.email);
  eq("D1 owner contact + owner-first-name local part, then own domain, then other", order,
    ["johnsmith@smithroof.example", "boss@other.example", "info@smithroof.example", "x@gmail.example"]);

  // RECEIVING only; a failure moves to the next address.
  const v1 = emailVerdict(place("d2", { ...base, emails: [e("a@d2.example", "https://d2.example/a", "INVALID"), e("b@d2.example", "https://d2.example/b", "RECEIVING")] }));
  eq("D2 a non-RECEIVING address is skipped for the next one", v1.ok === true && v1.email?.email, "b@d2.example");
  for (const status of ["INVALID", "UNKNOWN", "CATCH_ALL", "RISKY", "BLOCKED", "receiving-ish"]) {
    const v = emailVerdict(place("d3", { ...base, emails: [e("a@d3.example", "https://d3.example/", status)] }));
    check(`D3 status ${status} is not deliverable`, v.ok === false);
  }
  const unvalidated = emailVerdict(place("d4", { ...base, emails: [e("a@d4.example", "https://d4.example/")] }));
  eq("D4 an unvalidated address asks for validation, not a pass", [unvalidated.ok, unvalidated.ok === null && unvalidated.need, unvalidated.ok === null && unvalidated.email], [null, "validate", "a@d4.example"]);
  const tries = emailVerdict(place("d5", {
    ...base,
    emails: [e("a@d5.example", "https://d5.example/", "INVALID"), e("b@d5.example", "https://d5.example/", "INVALID"), e("c@d5.example", "https://d5.example/", "INVALID"), e("d@d5.example", "https://d5.example/")],
  }));
  eq(`D5 at most ${MAX_EMAIL_TRIES} validations per place`, tries.ok === false && tries.reason, "noReceiving");

  // The Source URL chain.
  const p = (over: Partial<CachedPlace>) => place("src", over);
  eq("D6a a URL source is used as is", resolveSourceUrl(e("a@src.example", "https://src.example/contact/"), p({ siteScanAt: null })), { url: "https://src.example/contact/" });
  eq("D6b a label source waits for the website scan", resolveSourceUrl(e("a@src.example", "yahoo"), p({ siteScanAt: null })), { scan: true });
  eq("D6c the page the scan found the exact address on", resolveSourceUrl(e("a@src.example", "yahoo"),
    p({ siteScanAt: T, siteScan: { emails: [{ email: "a@src.example", url: "https://src.example/team" }], owner: null, pages: [] } })), { url: "https://src.example/team" });
  eq("D6d else the Facebook page when the source is fb", resolveSourceUrl(e("a@src.example", "fb"),
    p({ siteScanAt: T, siteScan: { emails: [], owner: null, pages: [] }, facebookUrl: "https://www.facebook.com/src" })), { url: "https://www.facebook.com/src" });
  eq("D6e else nothing — the address is not used", resolveSourceUrl(e("a@src.example", "duckduckgo"),
    p({ siteScanAt: T, siteScan: { emails: [], owner: null, pages: [] }, facebookUrl: "https://www.facebook.com/src" })), { none: true });
  eq("D6f a Facebook-hosted 'website' is never scanned", resolveSourceUrl(e("a@src.example", "yahoo"),
    p({ siteScanAt: null, website: "https://www.facebook.com/src", domain: null })), { none: true });
  const dropped = emailVerdict(place("d7", { ...base, emails: [e("lone@d7.example", "duckduckgo", "RECEIVING")] }));
  eq("D7 a RECEIVING address with no page is dropped and counted noSourcePage", [dropped.ok, dropped.ok === false && dropped.reason, dropped.noSourcePage], [false, "noSourcePage", 1]);
  const chained = emailVerdict(place("d8", { ...base, emails: [e("first@d8.example", "bbb", "RECEIVING"), e("second@d8.example", "https://d8.example/c", "RECEIVING")] }));
  eq("D8 … and the next address with a page is used instead", chained.ok === true && chained.email, { email: "second@d8.example", sourceUrl: "https://d8.example/c" });
  eq("D9 no contacts lookup yet → that is the need", emailVerdict(place("d9")).ok === null && (emailVerdict(place("d9")) as { need: string }).need, "contacts");
  eq("D10 no own domain → never looked up", emailVerdict(place("d10", { domain: null })), { ok: false, reason: "noDomain" });
  eq("D11 First Name is the owner's first name", [firstNameOf("John Smith"), firstNameOf("Dr. Ana Lopez"), firstNameOf("Dr. Lopez"), firstNameOf(null), firstNameOf("A Bee & C Dee")], ["John", "Ana", "", "", "A"]);
}

// ── E · LinkedIn ────────────────────────────────────────────────────────────
{
  eq("E1 a bare handle becomes a profile URL", linkedinProfileUrl("fx-jane-doe"), "https://www.linkedin.com/in/fx-jane-doe");
  eq("E2 a profile URL is kept", linkedinProfileUrl("https://www.linkedin.com/in/fx-ann-lee"), "https://www.linkedin.com/in/fx-ann-lee");
  eq("E3 a company page is not a person's profile", linkedinProfileUrl("https://www.linkedin.com/company/fx-roof"), null);
  const withProfile = linkedinRowOf(place("li", { ownerName: "Jane Doe", ownerTitle: "Owner", linkedinUrl: "https://www.linkedin.com/in/fx-jane-doe", ownerSource: "outscraper" }));
  eq("E4 the owner's own profile when Outscraper has it", withProfile?.linkedinUrl, "https://www.linkedin.com/in/fx-jane-doe");
  const fallback = linkedinRowOf(place("li", { name: "Smith Roofing & Sons", ownerName: "Carl Rivers", ownerSource: "website" }));
  eq("E5 else the people search for owner + business", fallback?.linkedinUrl,
    "https://www.linkedin.com/search/results/people/?keywords=Carl%20Rivers%20Smith%20Roofing%20%26%20Sons");
  eq("E6 the search URL is exactly that", linkedinSearchUrl("A B", "C"), "https://www.linkedin.com/search/results/people/?keywords=A%20B%20C");
  eq("E7 Title is the stated role, else Owner", [linkedinRowOf(place("t", { ownerName: "Ann Lee", ownerTitle: "President & CEO" }))?.title, fallback?.title], ["President & CEO", "Owner"]);
  eq("E8 no owner → no LinkedIn row", linkedinRowOf(place("none")), null);
  eq("E9 LinkedIn qualifies on an owner name alone", linkedinVerdict(place("q", { ownerName: "Ann Lee" })), { ok: true });

  // E10 · Title from the role the WEBSITE states beside the owner's name.
  const about = (text: string) =>
    siteScanFromPages([{ url: "https://fx-roof-90.example/", html: "", text: "Home" }, { url: "https://fx-roof-90.example/about/", html: "", text }], "Fixture Roofing 90", extractOwnersRegex);
  const founded = about("Founded by Nora Vance in 1998, we roof New York.");
  eq("E10a 'Founded by …' → that owner, titled Founder", [founded.owner, founded.ownerTitle], ["Nora Vance", "Founder"]);
  eq("E10b 'Principal: …' → Principal", [about("Principal: Owen Pratt").owner, about("Principal: Owen Pratt").ownerTitle], ["Owen Pratt", "Principal"]);
  eq("E10c 'Jane Roe — Founder' → Founder", about("Jane Roe — Founder\nCall us today.").ownerTitle, "Founder");
  eq("E10d 'Owned & operated by …' → Owner", about("Owned & operated by Ray Dunn since 2001.").ownerTitle, "Owner");
  eq("E10e no role stated → none", [about("Meet Lena Hart, who answers every call.").owner, about("Meet Lena Hart, who answers every call.").ownerTitle], ["Lena Hart", null]);
  const webFounder = applyPatch(place("w90"), applySiteScan(place("w90"), founded, T));
  eq("E10f the LinkedIn Title is the site's stated role", linkedinRowOf(webFounder)?.title, "Founder");
  eq("E10g … no role stated → Owner", linkedinRowOf(applyPatch(place("w91"), applySiteScan(place("w91"), about("Meet Lena Hart, who answers every call."), T)))?.title, "Owner");
  eq("E10h … a website owner still never reaches the calls row", [webFounder.ownerSource, callsRowOf(webFounder).ownerName], ["website", null]);
  const old = parseSiteScan({ emails: [], owner: "Carl Rivers", pages: [] });
  eq("E10i a scan stored before the role was read still parses (Title falls back to Owner)",
    [old?.ownerTitle, linkedinRowOf(applyPatch(place("w92"), applySiteScan(place("w92"), old!, T)))?.title], [null, "Owner"]);
  // Live LinkedIn run: "<Name> Co-Founder" came out as the name "<Name> Co".
  eq("E10k 'Name Co-Founder' → the name without 'Co', titled Co-founder", [about("Dana Price Co-Founder").owner, about("Dana Price Co-Founder").ownerTitle], ["Dana Price", "Co-founder"]);
  eq("E10l 'Co-Owner: Name' → Co-owner", [about("Co-Owner: Rosa Lind").owner, about("Co-Owner: Rosa Lind").ownerTitle], ["Rosa Lind", "Co-owner"]);
  // Live LinkedIn run: the website regex exported "Learn More Do" and "The
  // Person Behind" as owners. Names shaped like the real ones must still pass.
  const real = ["Owen Pratt", "Ravi Haq", "C Marsh", "Lena Hart", "Ana Ruiz", "Ian McRae", "Bill Dunn Sr", "Mary-Kate O'Neil", "Nora Vance"];
  const junk = ["Learn More Do", "The Person Behind", "Contact Us Today", "Roofing Experts Team", "Nick", "Meet Our Crew", "Get A Free Quote", ""];
  check("E10m real owner names pass the person-name guard", real.every(isLikelyPersonName), real.filter((n) => !isLikelyPersonName(n)).join(", "));
  check("E10n page phrases do not", junk.every((n) => !isLikelyPersonName(n)), junk.filter(isLikelyPersonName).join(", "));
  const junkScan = siteScanFromPages([{ url: "https://fx-roof-91.example/", html: "", text: "Home" }, { url: "https://fx-roof-91.example/about/", html: "", text: "x" }], "Fixture Roofing 91", () => ["The Person Behind"]);
  eq("E10o a junk name from the extractor is no owner", [junkScan.owner, junkScan.ownerTitle], [null, null]);
  const nextHit = siteScanFromPages([{ url: "https://fx-roof-92.example/", html: "", text: "Home" }, { url: "https://fx-roof-92.example/about/", html: "", text: "x" }], "Fixture Roofing 92", () => ["Learn More Do", "Dana Price"]);
  eq("E10p … and a real name after it is still found", nextHit.owner, "Dana Price");
  eq("E10q a junk owner in an OLD stored scan reads as none", parseSiteScan({ emails: [], owner: "The Person Behind", ownerTitle: "Owner", pages: [] })?.owner, null);
  eq("E10j a stored role survives the round trip", parseSiteScan(JSON.parse(JSON.stringify(founded)))?.ownerTitle, "Founder");
}

// ── F · Targeting ───────────────────────────────────────────────────────────
{
  eq("F1 calls search 803 Eastern localities", CALL_LOCALITIES.length, 803);
  eq("F2 email + LinkedIn search 1,648 (the rotation minus Quebec)", ALL_LOCALITIES.length, 1648);
  check("F3 no Quebec locality anywhere", ![...CALL_LOCALITIES, ...ALL_LOCALITIES].some((l) => l.endsWith(", QC")));
  const callZones = new Set(CALL_LOCALITIES.map((l) => METRO_TIMEZONES[l]));
  check("F4 no Halifax or St John's zone among calls localities", !callZones.has("America/Halifax") && !callZones.has("America/St_Johns"));
  check("F5 every calls locality is on an Eastern zone", CALL_LOCALITIES.every((l) => EASTERN_ZONES.has(METRO_TIMEZONES[l])));
  eq("F6 calls = the east rotation minus Quebec minus non-Eastern zones",
    CALL_LOCALITIES.length, metrosInRegions(["east"]).filter((l) => !l.endsWith(", QC") && EASTERN_ZONES.has(METRO_TIMEZONES[l])).length);
  check("F7 email/LinkedIn keep Central, Mountain, Pacific and Atlantic localities",
    ["Chicago, IL", "Denver, CO", "Los Angeles, CA", "Halifax, NS"].every((l) => ALL_LOCALITIES.includes(l)));
  eq("F8 email/LinkedIn = the whole rotation minus Quebec", ALL_LOCALITIES.length, metrosInRegions([...REGIONS]).filter((l) => !l.endsWith(", QC")).length);
  eq("F9 search query shape (US)", searchQuery("Buffalo, NY"), "Roofing contractor, Buffalo, NY, USA");
  eq("F10 search query shape (Canada)", searchQuery("Toronto, ON"), "Roofing contractor, Toronto, ON, Canada");

  const ny = (over: Partial<PlaceRow>) => row("t", over);
  check("F11 a plain Eastern record is a calls candidate", isCandidate("calls", ny({})));
  check("F12 a record whose own time_zone is Central is NOT, even under an Eastern search", !isCandidate("calls", ny({ timeZone: "America/Chicago" })));
  check("F13 an Atlantic (Halifax) record is not", !isCandidate("calls", ny({ timeZone: "America/Halifax" })));
  check("F14 a Newfoundland record is not", !isCandidate("calls", ny({ timeZone: "America/St_Johns" })));
  check("F15 … but all three are email and LinkedIn candidates", ["America/Chicago", "America/Halifax", "America/St_Johns"].every((tz) =>
    isCandidate("email", ny({ timeZone: tz })) && isCandidate("linkedin", ny({ timeZone: tz }))));
  check("F16 a Quebec business is out of every channel, wherever it was found",
    (["calls", "email", "linkedin"] as LeadChannel[]).every((c) => !isCandidate(c, ny({ state: "QC", timeZone: "America/Toronto" }))));
  check("F17 a Quebec locality is out of every channel", (["calls", "email", "linkedin"] as LeadChannel[]).every((c) => !isCandidate(c, ny({ locality: "Montreal, QC" }))));
  check("F18 under 5 reviews is out", !isCandidate("email", ny({ reviewCount: 4 })) && isCandidate("email", ny({ reviewCount: 5 })));
  check("F19 not OPERATIONAL is out", !isCandidate("email", ny({ businessStatus: "CLOSED_TEMPORARILY" })) && !isCandidate("email", ny({ businessStatus: "CLOSED_PERMANENTLY" })));
  check("F20 calls need a dialable phone", !isCandidate("calls", ny({ phone: "555" })) && !isCandidate("calls", ny({ phone: null })) && isCandidate("email", ny({ phone: null })));
  check("F21 calls only from calls localities", !isCandidate("calls", ny({ locality: "Chicago, IL" })) && isCandidate("email", ny({ locality: "Chicago, IL" })));

  const ca = mapRecord({ place_id: "p", name: "N", state: "Ontario", state_code: null, country_code: "CA", reviews: 12, time_zone: "America/Toronto", website: "https://www.n-roof.example/x" }, "Toronto, ON");
  eq("F22 a Canadian record's state comes from its name (state_code is null)", ca?.state, "ON");
  eq("F23 the domain is the website host without www", ca?.domain, "n-roof.example");
  eq("F24 a Facebook page is not a domain", mapRecord({ place_id: "p", name: "N", website: "https://www.facebook.com/n" }, "Toronto, ON")?.domain, null);
  eq("F25 a record with no place id is dropped", mapRecord({ name: "N" }, "Toronto, ON"), null);
  const ranked = [row("b", { reviewCount: 50, rating: 4 }), row("a", { reviewCount: 50, rating: 4 }), row("c", { reviewCount: 50, rating: 4.9 }), row("d", { reviewCount: 900, rating: 3 })]
    .sort(compareCandidates).map((x) => x.googlePlaceId);
  eq("F26 rank: most reviews, then rating, then place id", ranked, ["d", "c", "a", "b"]);
}

// ── G · Maps pages ──────────────────────────────────────────────────────────
{
  const locs = ["Big, NY", "Mid, NY", "Small, NY"];
  const done = (locality: string, skip: number, records: number): SearchRow => ({ locality, skip, status: "done", records, updatedAt: T });
  eq("G1 first pages, biggest market first", nextPages(locs, [], 2, T), [{ locality: "Big, NY", skip: 0 }, { locality: "Mid, NY", skip: 0 }]);
  eq("G2 a searched page is never offered again", nextPages(locs, [done("Big, NY", 0, 20)], 1, T), [{ locality: "Mid, NY", skip: 0 }]);
  eq("G3 deeper only once every first page is done, and only under a FULL page",
    nextPages(locs, [done("Big, NY", 0, 20), done("Mid, NY", 0, 7), done("Small, NY", 0, 20)], 5, T),
    [{ locality: "Big, NY", skip: 20 }, { locality: "Small, NY", skip: 20 }]);
  eq("G4 one depth at a time", nextPages(locs, [done("Big, NY", 0, 20), done("Mid, NY", 0, 20), done("Small, NY", 0, 3), done("Big, NY", 20, 20)], 3, T),
    [{ locality: "Mid, NY", skip: 20 }, { locality: "Big, NY", skip: 40 }]);
  const deep = Array.from({ length: 20 }, (_, i) => done("Big, NY", i * PAGE_SIZE, 20));
  eq("G5 never past skipPlaces 380 (400 places per query)", nextPages(["Big, NY"], deep, 5, T), []);
  const pending: SearchRow = { locality: "Big, NY", skip: 0, status: "pending", records: null, updatedAt: T };
  eq("G6 a page in flight is not searched twice", nextPages(["Big, NY"], [pending], 1, T + 60_000), []);
  eq("G7 … unless it was abandoned long ago", nextPages(["Big, NY"], [pending], 1, T + 3 * 3_600_000), [{ locality: "Big, NY", skip: 0 }]);
  eq("G8 a failed page may be searched again", nextPages(["Big, NY"], [{ ...pending, status: "failed" }], 1, T), [{ locality: "Big, NY", skip: 0 }]);
}

// ── H · Estimate and the balance gate ───────────────────────────────────────
{
  const empty = { ready: 0, unenriched: 0 };
  const c = estimateRun("calls", 70, empty);
  const l = estimateRun("linkedin", 20, empty);
  const m = estimateRun("email", 360, empty);
  eq("H1 calls 70: expected units", c.expected, { records: 88, phones: 70, contacts: 70, validate: 70 });
  eq("H2 calls 70: max units (the run's hard caps)", c.max, { records: 180, phones: 70, contacts: 70, validate: 210 });
  eq("H3 calls 70: $ expected / max", [c.expectedUsd, c.maxUsd], [1.03, 1.73]);
  eq("H4 linkedin 20: units", [l.expected, l.max], [{ records: 209, phones: 0, contacts: 167, validate: 0 }, { records: 420, phones: 0, contacts: 334, validate: 0 }]);
  eq("H5 linkedin 20: $", [l.expectedUsd, l.maxUsd], [1.13, 2.26]);
  eq("H6 email 360: units", [m.expected, m.max], [{ records: 1125, phones: 0, contacts: 900, validate: 900 }, { records: 2260, phones: 0, contacts: 1800, validate: 5400 }]);
  eq("H7 email 360: $", [m.expectedUsd, m.maxUsd], [8.78, 28.38]);
  const warm = estimateRun("email", 10, { ready: 4, unenriched: 5 });
  eq("H8 the cache reduces it: 4 ready are free, 5 cached need enrichment only", [warm.fromCache, warm.expected.contacts, warm.expected.records], [4, 15, 13]);
  const full = estimateRun("linkedin", 3, { ready: 9, unenriched: 0 });
  eq("H9 a cache that already covers N costs nothing", [full.expectedUsd, full.maxUsd, full.max], [0, 0, { records: 0, phones: 0, contacts: 0, validate: 0 }]);
  // Live run 3: 5 LinkedIn leads over a cache that looked like enough got a
  // records cap of 0 and stopped at 4 of 5 with most of its budget unspent.
  const looksEnough = estimateRun("linkedin", 5, { ready: 0, unenriched: Math.ceil(5 / QUALIFY_YIELD.linkedin) });
  eq("H15 a cache that only LOOKS like enough expects no search…", looksEnough.expected.records, 0);
  check("H15b … but its max still leaves room to search on", looksEnough.max.records >= PAGE_SIZE, JSON.stringify(looksEnough.max));
  check("H10 max ≥ expected for every channel and size", (["calls", "email", "linkedin"] as LeadChannel[]).every((ch) =>
    [1, 7, 20, 70, 360, 2000].every((n) => { const e = estimateRun(ch, n, empty); return e.maxUsd >= e.expectedUsd; })));

  eq("H11 balance below the max → refused", startDecision(1.0, c).ok, false);
  eq("H11b above the expected cost but below the max → still refused", startDecision(1.5, c).ok, false);
  check("H12 the refusal says why", (startDecision(1.0, c) as { reason: string }).reason.includes("$1.00") && (startDecision(1.0, c) as { reason: string }).reason.includes("$1.73"));
  eq("H13 balance exactly the max → allowed", startDecision(1.73, c).ok, true);
  eq("H14 unreadable balance → refused", startDecision(null, c).ok, false);
  eq("H15 initial state carries the caps from the max", initialRunState(c).caps, c.max);
}

// ── K · One lead, many listings ─────────────────────────────────────────────
// A multi-location roofer has several Google listings (several place ids) on
// one website, so one set of addresses — and often one number, one owner.
const FULL: Budget = { phones: true, contacts: true, validate: true };
/** An email-ready place: contacts looked up, site scanned, addresses as given. */
const mailable = (id: string, domain: string, emails: [string, string | null, string | null][], over: Partial<CachedPlace> = {}): CachedPlace =>
  place(id, {
    domain,
    website: `https://${domain}/`,
    contactsAt: T,
    contacts: {},
    siteScanAt: T,
    siteScan: { emails: [], owner: null, pages: [] },
    emails: emails.map(([email, source, status]) => ({ email, source, fromOwner: false, sourceUrl: null, status, validatedAt: status ? T : null })),
    ...over,
  });
const walkOf = (channel: LeadChannel, target: number, places: CachedPlace[], exported?: Set<string>) => {
  const wk = createWalker(channel, target, FULL, exported);
  for (const p of [...places].sort(compareCandidates)) if (!wk.push(p)) break;
  return wk.result(true);
};
const DUP = "info@dup-roof.example";
const dupA = mailable("fx-dup-a", "dup-roof.example", [[DUP, "https://dup-roof.example/contact", "RECEIVING"]], { name: "Dup Roofing", reviewCount: 90 });
const dupB = mailable("fx-dup-b", "dup-roof.example", [[DUP, "https://dup-roof.example/contact", "RECEIVING"]], { name: "Dup Roofing", reviewCount: 80 });
const dupC = mailable("fx-dup-c", "dup-roof.example", [[DUP, "https://dup-roof.example/contact", "RECEIVING"], ["office@dup-roof.example", "https://dup-roof.example/c", "RECEIVING"]], { name: "Dup Roofing", reviewCount: 70 });
{
  const k1 = walkOf("email", 2, [dupA, dupB]);
  eq("K1a two listings, one address: the walk takes the better-reviewed one only", [k1.selected.map((p) => p.googlePlaceId), k1.rejected.duplicate], [["fx-dup-a"], 1]);
  const f1 = buildRunFile("email", [dupA, dupB], "2026-10-28", 1);
  eq("K1b even handed both, the email file carries the address once", parseCsv(f1.csv).slice(1).map((r) => r[0]), [DUP]);
  eq("K1c the ledger row records the address it went to", f1.ledger, [{ googlePlaceId: "fx-dup-a", email: DUP }]);
  const k2 = walkOf("email", 2, [dupA, dupB], new Set([DUP]));
  eq("K2 an address already sent in an earlier batch is never picked again", [k2.selected.length, k2.rejected.duplicate], [0, 2]);
  const k3 = walkOf("email", 2, [dupA, dupC]);
  const f3 = buildRunFile("email", k3.selected, "2026-10-28", 1);
  eq("K3 a listing with another deliverable address uses that one instead", parseCsv(f3.csv).slice(1).map((r) => [r[0], r[7]]),
    [[DUP, "https://dup-roof.example/contact"], ["office@dup-roof.example", "https://dup-roof.example/c"]]);
  eq("K3b … and the file picks exactly as the walk did, given the addresses already sent",
    parseCsv(buildRunFile("email", [dupC], "2026-10-28", 2, new Set([DUP])).csv).slice(1).map((r) => r[0]), ["office@dup-roof.example"]);
  check("K3c the walk never asks to validate an address it cannot use", (() => {
    const unvalidated = mailable("fx-dup-d", "dup-roof.example", [[DUP, "https://dup-roof.example/contact", null]], { reviewCount: 60 });
    const k = walkOf("email", 2, [dupA, unvalidated]);
    return k.needs.validate.length === 0 && k.rejected.duplicate === 1;
  })());
  eq("K3d the same address in another case is the same address", emailVerdict(mailable("fx-dup-e", "dup-roof.example", [["INFO@Dup-Roof.example", "https://dup-roof.example/", "RECEIVING"]]), FULL, new Set([DUP])).ok, false);

  const ph = (id: string, phone: string, reviews: number) => place(id, { phone, reviewCount: reviews });
  const k4 = walkOf("calls", 3, [ph("fx-ph-a", "+1 212-555-0170", 90), ph("fx-ph-b", "(212) 555-0170", 80), ph("fx-ph-c", "+1 212-555-0171", 70)]);
  eq("K4a calls: one number is dialled once per file", [k4.selected.map((p) => p.googlePlaceId), k4.rejected.duplicate], [["fx-ph-a", "fx-ph-c"], 1]);
  const k4b = walkOf("calls", 3, [ph("fx-ph-b", "(212) 555-0170", 80), ph("fx-ph-c", "+1 212-555-0171", 70)], new Set([leadKey("calls", ph("x", "+1 212-555-0170", 1))!]));
  eq("K4b … and never again in a later file", k4b.selected.map((p) => p.googlePlaceId), ["fx-ph-c"]);

  const own = (id: string, domain: string, reviews: number) => place(id, { domain, ownerName: "Nora Vance", ownerSource: "website", reviewCount: reviews });
  const k5 = walkOf("linkedin", 3, [own("fx-li-a", "vance-roof.example", 90), own("fx-li-b", "vance-roof.example", 80), own("fx-li-c", "other-roof.example", 70)]);
  eq("K5a LinkedIn: one owner of one business is looked up once", [k5.selected.map((p) => p.googlePlaceId), k5.rejected.duplicate], [["fx-li-a", "fx-li-c"], 1]);
  eq("K5b … and never again in a later file", walkOf("linkedin", 3, [own("fx-li-b", "vance-roof.example", 80)], new Set([leadKey("linkedin", own("x", "vance-roof.example", 1))!])).selected.length, 0);
}

// ── I · The engine, end to end ──────────────────────────────────────────────
interface Fx {
  maps: Record<string, unknown[]>;
  phones: { query: string; carrier_type: string | null; carrier_name: string }[];
  contacts: Record<string, unknown>[];
  validator: { query: string; status: string; status_details: string }[];
  pages: Record<string, { html: string; text: string }>;
}
const FX = JSON.parse(read("_fixtures/leads/outscraper.json")) as Fx;
const digitsOf = (s: string) => s.replace(/\D/g, "");

class World {
  places = new Map<string, CachedPlace>();
  searchRows = new Map<string, SearchRow>();
  ledgers: Record<LeadChannel, Set<string>> = { calls: new Set(), linkedin: new Set(), email: new Set() };
  /** LeadExport.email: every address the email channel sent (unique). */
  mailed = new Set<string>();
  tasks = new Map<string, { reads: number; data: unknown }>();
  sent = { maps: [] as string[], phones: [] as string[], contacts: [] as string[], validate: [] as string[] };
  clock = T;
  seq = 0;
  emailBatch = 0;
  failNext: string | null = null;
  /** Outscraper REFUSES to start this kind of task (an HTTP 429/5xx from
   *  startTask): return the error message, or null to let it start. */
  refuse: ((kind: "maps" | "phones" | "contacts" | "validate", region?: string) => string | null) | null = null;
  constructor(public known: Set<string> = new Set()) {}
  private gate(kind: "maps" | "phones" | "contacts" | "validate", region?: string) {
    const why = this.refuse?.(kind, region);
    if (why) throw new Error(why);
  }

  private task(data: unknown) {
    const id = `fx-task-${++this.seq}`;
    this.tasks.set(id, { reads: 0, data: this.failNext ? { __fail: this.failNext } : data });
    this.failNext = null;
    return { id, url: `https://api.outscraper.cloud/requests/${id}` };
  }

  io(): LeadIO {
    const w = this;
    return {
      now: () => w.clock,
      async startMaps(queries, skip, region) {
        w.gate("maps", region);
        const data = queries.map((q) => {
          const locality = q.replace(/^Roofing contractor, /, "").replace(/, (USA|Canada)$/, "");
          w.sent.maps.push(`${locality}|${skip}`);
          return FX.maps[`${locality}|${skip}`] ?? [];
        });
        return w.task(data);
      },
      async startPhones(phones) {
        w.gate("phones");
        w.sent.phones.push(...phones);
        return w.task(phones.map((p) => FX.phones.find((x) => digitsOf(x.query) === digitsOf(p)) ?? { query: p, carrier_type: null, carrier_name: "See available results" }));
      },
      async startContacts(domains) {
        w.gate("contacts");
        w.sent.contacts.push(...domains);
        return w.task(domains.map((d) => FX.contacts.find((c) => c.query === d) ?? { query: d, domain: d, emails: [], contacts: [], socials: {} }));
      },
      async startValidate(emails) {
        w.gate("validate");
        w.sent.validate.push(...emails);
        return w.task(emails.flatMap((e) => FX.validator.filter((v) => v.query === e)));
      },
      async fetchTask(url) {
        const t = w.tasks.get(url.split("/").pop() as string);
        if (!t) return { status: "HTTP 404", data: null };
        t.reads++;
        if (t.reads === 1) return { status: "Pending", data: null }; // every task waits one poll
        const fail = (t.data as { __fail?: string } | null)?.__fail;
        return fail ? { status: fail, data: null } : { status: "Success", data: t.data };
      },
      scanSite: (website, name) =>
        scanSiteWith(website, name, async (url) => FX.pages[url] ?? { html: "", text: "" }, extractOwnersRegex, 1000),
      async searches() {
        return Array.from(w.searchRows.values());
      },
      async markSearches(pages, status) {
        for (const p of pages) {
          const k = `${p.locality}|${p.skip}`;
          const have = w.searchRows.get(k);
          if (status === "failed") {
            if (have?.status === "pending") w.searchRows.set(k, { ...have, status: "failed", updatedAt: w.clock });
          } else w.searchRows.set(k, { locality: p.locality, skip: p.skip, status, records: null, updatedAt: w.clock });
        }
      },
      async savePlaces(rows, pages) {
        for (const r of rows) if (!w.places.has(r.googlePlaceId)) w.places.set(r.googlePlaceId, newCachedPlace(r));
        for (const p of pages) w.searchRows.set(`${p.locality}|${p.skip}`, { ...p, status: "done", updatedAt: w.clock });
      },
      async cachedPlaces(_channel, offset, limit) {
        return Array.from(w.places.values()).sort(compareCandidates).slice(offset, offset + limit).map((p) => structuredClone(p));
      },
      async ledger(channel) {
        return new Set(w.ledgers[channel]);
      },
      async exportedKeys(channel) {
        if (channel === "email") return new Set(w.mailed);
        return new Set(Array.from(w.ledgers[channel]).flatMap((id) => (w.places.has(id) ? leadKey(channel, w.places.get(id)!) ?? [] : [])));
      },
      async knownPlaceIds(ids) {
        return new Set(ids.filter((id) => w.known.has(id)));
      },
      async placesByIds(ids) {
        return ids.flatMap((id) => (w.places.has(id) ? [structuredClone(w.places.get(id)!)] : []));
      },
      async updatePlaces(patches) {
        for (const p of patches) w.places.set(p.googlePlaceId, applyPatch(w.places.get(p.googlePlaceId)!, structuredClone(p)));
      },
    };
  }

  /** What lead-io.ts commitStep does: the file (email: given every address
   *  already sent), then the ledger — unique by place, and by address. */
  commit(channel: LeadChannel, places: CachedPlace[]) {
    const batchNo = channel === "email" && places.length ? this.emailBatch + 1 : null;
    const file = buildRunFile(channel, places, "2026-10-28", batchNo, channel === "email" ? new Set(this.mailed) : undefined);
    if (file.placeIds.some((id) => this.ledgers[channel].has(id))) throw new Error("ledger unique violation");
    const addrs = file.ledger.flatMap((l) => l.email ?? []);
    if (addrs.some((a) => this.mailed.has(a)) || new Set(addrs).size !== addrs.length) throw new Error("ledger unique violation (email)");
    for (const id of file.placeIds) this.ledgers[channel].add(id);
    for (const a of addrs) this.mailed.add(a);
    if (batchNo && file.rowCount) this.emailBatch = batchNo;
    return file;
  }
}

/** A run, stepped like the card polls it. The state goes through JSON and the
 *  zod schema on EVERY step, exactly as it does through LeadRun.state. */
async function run(w: World, channel: LeadChannel, target: number, opts: { maxSteps?: number; state?: RunState } = {}) {
  const io = w.io();
  const est = estimateRun(channel, target, await tallyCache(channel, target, io));
  let state: RunState = opts.state ?? initialRunState(est);
  let status: RunStatus = "running";
  let file: ReturnType<World["commit"]> | null = null;
  let steps = 0;
  const limit = opts.maxSteps ?? 4000;
  while (status === "running" && steps < limit) {
    const stored = parseRunState(JSON.parse(JSON.stringify(state)));
    if (!stored) throw new Error("state did not survive a round trip");
    const r = await stepRun({ channel, target, state: stored }, io);
    steps++;
    state = r.state;
    status = r.status;
    if (r.finish) file = w.commit(channel, r.finish);
    w.clock += 3000;
  }
  return { state, status, file, steps, est, rows: file ? parseCsv(file.csv).slice(1) : [] };
}

const counts = (xs: string[]) => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>());
const noRepeats = (xs: string[]) => Array.from(counts(xs).entries()).filter(([, n]) => n > 1).map(([k]) => k);
const pid = (n: number) => `fx-place-${String(n).padStart(2, "0")}`;

async function engine() {
  const w = new World(new Set([pid(11), pid(12)])); // 11 is a Business, 12 is in the SDR pool

  // I1 · calls 3 from nothing
  const c1 = await run(w, "calls", 3);
  eq("I1a calls run finishes", [c1.status, c1.state.stop], ["done", "target"]);
  eq("I1b exactly 3 rows", c1.file?.rowCount, 3);
  eq("I1c the top 3 by reviews, written mobile first", c1.rows.map((r) => r[2]), ["Fixture Roof Co.", "Fixture Roofing 01 LLC - New York", "Fixture Roofing 02 Inc. | Since 1990"]);
  eq("I1d phone types from the Phone Enricher", c1.rows.map((r) => r[4]), ["mobile", "landline", "landline"]);
  eq("I1e owner only from an Outscraper owner contact (01: Jane Doe; 02's estimator: blank)", c1.rows.map((r) => `${r[0]} ${r[1]}`.trim()), ["", "Jane Doe", ""]);
  eq("I1f email: the RECEIVING one, after a failed first try", c1.rows.map((r) => r[5]),
    ["help@fx-roof-03.example", "jane@fx-roof-01.example", "bob@fx-roof-02.example"]);
  eq("I1g the ledger holds exactly those 3", Array.from(w.ledgers.calls).sort(), [pid(1), pid(2), pid(3)]);
  check("I1h only enrichment for the 3 selected (phones)", w.sent.phones.length === 3, `${w.sent.phones.length}`);
  check("I1i extras stay in the cache (the whole page is stored)", w.places.size === 20, `${w.places.size}`);
  check("I1j actual cost is reported and within the max", c1.state.costUsd > 0 && c1.state.costUsd <= c1.est.maxUsd, `${c1.state.costUsd} / ${c1.est.maxUsd}`);

  // I2 · calls again: never a repeat; Business, SDR, Quebec, Central, Atlantic all skipped
  const c2 = await run(w, "calls", 3);
  const c2ids = c1.file && c2.file ? c2.file.placeIds : [];
  eq("I2a the next 3, none from the first run", [...c2ids].sort(), [pid(4), pid(13), pid(14)]);
  check("I2b never a place already a Business or in the SDR pool", !c2ids.includes(pid(11)) && !c2ids.includes(pid(12)));
  eq("I2c Ontario record kept with state ON; unknown phone type blank", c2.rows.map((r) => [r[2], r[4], r[8]]), [
    ["Fixture Roofing 13 (Ontario)", "mobile", "ON"],
    ["Fixture Roofing 04", "", "NY"],
    ["Fixture Roofing 14 (Facebook site)", "landline", "NY"],
  ]);
  eq("I2d no new Maps page was paid for (the cache had them)", w.sent.maps, ["New York, NY|0"]);

  // I3 · email 2: cross-channel allowed, Source URL on every row, extras kept
  const sentBefore = { ...w.sent, contacts: [...w.sent.contacts], validate: [...w.sent.validate] };
  const e1 = await run(w, "email", 2);
  eq("I3a exactly 2 email rows", e1.file?.rowCount, 2);
  eq("I3b batch 1", e1.file?.fileName, "email-batch-2026-10-28-1.csv");
  eq("I3c places already exported for CALLS go out by email (channels do not block each other)", e1.file?.placeIds, [pid(1), pid(2)]);
  eq("I3d rows: owner's own address, first name, cleaned company, Source URL", e1.rows.map((r) => [r[0], r[1], r[2], r[7]]), [
    ["jane@fx-roof-01.example", "Jane", "Fixture Roofing 01", "https://fx-roof-01.example/contact/"],
    ["carl@fx-roof-02.example", "Carl", "Fixture Roofing 02", "https://fx-roof-02.example/about-us/"],
  ]);
  check("I3e every email row has a real page URL", e1.rows.every((r) => /^https:\/\//.test(r[7])));
  check("I3f a validation paid for by the calls run was not paid again", !w.sent.validate.slice(sentBefore.validate.length).includes("jane@fx-roof-01.example"));
  const p03 = w.places.get(pid(3))!;
  check("I3g a qualified extra (03) stays in the cache, unexported", emailVerdict(p03).ok === true && !w.ledgers.email.has(pid(3)));

  // I4 · email again: the extras, at no cost
  const e2 = await run(w, "email", 2);
  eq("I4a the leftovers, without paying again", [e2.file?.placeIds, e2.state.spent], [[pid(3), pid(4)], { records: 0, phones: 0, contacts: 0, validate: 0, siteScans: 0 }]);
  eq("I4b batch 2", e2.file?.fileName, "email-batch-2026-10-28-2.csv");
  eq("I4c the Facebook page is 04's source (fb, nothing on its site)", e2.rows.map((r) => r[7]), ["https://fx-roof-03.example/contact", "https://www.facebook.com/fx-roof-04"]);

  // I5 · LinkedIn
  const l1 = await run(w, "linkedin", 2);
  eq("I5a LinkedIn: Outscraper's profile, else the people search", l1.rows, [
    ["Jane Doe", "Owner", "Fixture Roofing 01 LLC - New York", "New York", "NY", "https://www.linkedin.com/in/fx-jane-doe"],
    ["Carl Rivers", "Owner", "Fixture Roofing 02 Inc. | Since 1990", "New York", "NY", linkedinSearchUrl("Carl Rivers", "Fixture Roofing 02 Inc. | Since 1990")],
  ]);
  const l2 = await run(w, "linkedin", 2);
  eq("I5b the next two, owners found by Outscraper (a founder) and by the free site scan", l2.rows.map((r) => [r[0], r[1]]), [["Rita Moss", "Founder"], ["Dana Cruz", "Owner"]]);
  check("I5c a Central-time business is fine for LinkedIn", l2.file?.placeIds.includes(pid(8)) === true);

  // I6 · calls until the supply runs out: deeper pages, then a short finish
  const c3 = await run(w, "calls", 30);
  eq("I6a short, and says so", [c3.status, c3.state.stop, c3.file?.rowCount], ["done", "exhausted", 15]);
  const firstDeep = w.sent.maps.indexOf("New York, NY|20");
  check("I6b the deeper NY page came only after every first page", firstDeep === CALL_LOCALITIES.length, `${firstDeep}`);
  check("I6c a short first page is never deepened", !w.sent.maps.includes("Philadelphia, PA|20") && !w.sent.maps.includes("New York, NY|40"));
  eq("I6d no Maps page was ever paid for twice", noRepeats(w.sent.maps), []);
  eq("I6e no domain looked up twice", noRepeats(w.sent.contacts), []);
  eq("I6f no phone enriched twice", noRepeats(w.sent.phones), []);
  eq("I6g no address validated twice", noRepeats(w.sent.validate), []);
  const callsAll = [...(c1.file?.placeIds ?? []), ...(c2.file?.placeIds ?? []), ...(c3.file?.placeIds ?? [])];
  eq("I6h across three calls runs, never a place twice", noRepeats(callsAll), []);
  for (const banned of [5, 6, 7, 8, 9, 10, 11, 12]) check(`I6i calls never exported ${pid(banned)}`, !callsAll.includes(pid(banned)));
  check("I6j the CEO contact named on calls; the VP and the manager not", c3.rows.some((r) => r[0] === "Ann" && r[1] === "Lee") &&
    !c3.rows.some((r) => r[0] === "Tom" || r[0] === "Sue"));
  const top = c3.rows.findIndex((r) => r[4] !== "mobile");
  check("I6k mobiles first", top > 0 && c3.rows.slice(top).every((r) => r[4] !== "mobile"));

  // I6l · calls tally only the N it would take: ready places further down do not zero the caps
  const wt = new World();
  const tio = wt.io();
  const mk = (n: number, reviews: number, ready: boolean) => {
    const p = place(`fx-t-${n}`, { reviewCount: reviews, phone: `+1 212-555-02${String(n).padStart(2, "0")}` });
    wt.places.set(p.googlePlaceId, ready ? { ...p, phoneType: "mobile", phoneTypeAt: T, contactsAt: T, contacts: {} } : p);
  };
  mk(1, 900, false), mk(2, 800, false), mk(3, 10, true), mk(4, 9, true);
  eq("I6l calls 2: the top 2 are unenriched, so both are paid for", await tallyCache("calls", 2, tio), { ready: 0, unenriched: 2 });
  eq("I6m email/LinkedIn count the whole cache", (await tallyCache("linkedin", 2, tio)).unenriched, 4);

  // I7 · a cut-off run resumes from its stored state, paying nothing twice
  const w2 = new World();
  const half = await run(w2, "email", 1, { maxSteps: 1 });
  eq("I7a the cut-off run left a Maps task in flight", [half.status, half.state.pending.map((t) => t.kind)], ["running", ["maps"]]);
  const resumed = await run(w2, "email", 1, { state: half.state });
  eq("I7b resumed to the end", [resumed.status, resumed.file?.rowCount], ["done", 1]);
  eq("I7c the page searched once", w2.sent.maps, ["New York, NY|0"]);

  // I8 · a failed task fails the run, keeps what was stored, and frees the page
  const w3 = new World();
  w3.failNext = "Failed";
  const bad = await run(w3, "linkedin", 1);
  check("I8a the run reports the failed task", bad.status === "failed" && /failed: Failed/.test(bad.state.error ?? ""), String(bad.state.error));
  eq("I8b its page is released", w3.searchRows.get("New York, NY|0")?.status, "failed");
  const again = await run(w3, "linkedin", 1);
  eq("I8c the next run searches it again and finishes", [again.status, w3.sent.maps], ["done", ["New York, NY|0", "New York, NY|0"]]);

  // I9 · one start REFUSED while its sibling starts: the started task is
  // billed, so the run reads and stores it before it stops.
  const w9 = new World();
  w9.refuse = (kind) => (kind === "phones" ? "Outscraper /phones-enricher refused the task (HTTP 429)" : null);
  const h9 = await run(w9, "calls", 3, { maxSteps: 3 }); // search, wait, then enrich (contacts start, phones refused)
  eq("I9a the refusal does not drop the contacts task that started", [h9.status, h9.state.pending.map((t) => t.kind)], ["running", ["contacts"]]);
  check("I9b … the run says it is stopping, and why", /^Stopping \(.*HTTP 429/.test(h9.state.label), h9.state.label);
  eq("I9c … and its spend is counted", h9.state.spent.contacts, 3);
  const r9 = await run(w9, "calls", 3, { state: h9.state });
  check("I9d then the run fails and says why", r9.status === "failed" && /HTTP 429/.test(r9.state.error ?? "") && r9.state.pending.length === 0, String(r9.state.error));
  check("I9e the contacts it paid for are stored", [pid(1), pid(2), pid(3)].every((id) => w9.places.get(id)?.contactsAt !== null));
  eq("I9f the cost shows what was spent: 20 Maps records + 3 contacts lookups", [r9.state.spent.records, r9.state.spent.contacts, r9.state.costUsd], [20, 3, 0.07]);
  w9.refuse = null;
  const r9b = await run(w9, "calls", 3);
  eq("I9g the next run finishes", [r9b.status, r9b.file?.rowCount], ["done", 3]);
  eq("I9h … without buying a single domain or page twice", [noRepeats(w9.sent.contacts), noRepeats(w9.sent.maps)], [[], []]);

  // I10 · Maps: the Canadian request refused while the US one starts.
  const firstCa = CALL_LOCALITIES.findIndex((l) => regionOfLocality(l) === "CA");
  check("I10 setup: a Canadian locality is among the first pages a calls run searches", firstCa > 0 && firstCa < 40, `${firstCa}`);
  const caPage = CALL_LOCALITIES[firstCa];
  const usPages = CALL_LOCALITIES.slice(0, firstCa);
  const w10 = new World();
  w10.refuse = (kind, region) => (kind === "maps" && region === "CA" ? "Outscraper /maps/search-v3 refused the task (HTTP 503)" : null);
  const target10 = (firstCa + 1) * PAGE_SIZE * 0.8; // exactly enough deficit for the first firstCa + 1 pages
  const h10 = await run(w10, "calls", target10, { maxSteps: 1 });
  eq("I10a the US task that started stays in flight", [h10.status, h10.state.pending.map((t) => [t.kind, t.items.length])], ["running", [["maps", usPages.length]]]);
  check("I10b its pages are marked in flight; the refused Canadian page is left free",
    usPages.every((l) => w10.searchRows.get(`${l}|0`)?.status === "pending") && !w10.searchRows.has(`${caPage}|0`));
  const r10 = await run(w10, "calls", target10, { state: h10.state });
  check("I10c then the run fails with the refusal", r10.status === "failed" && /HTTP 503/.test(r10.state.error ?? ""), String(r10.state.error));
  check("I10d … after storing every US page it paid for", usPages.every((l) => w10.searchRows.get(`${l}|0`)?.status === "done") && w10.places.has(pid(1)) && w10.places.has(pid(31)));
  w10.refuse = null;
  await run(w10, "calls", 30);
  eq("I10e the next run searches the Canadian page once, and no US page again", [w10.sent.maps.filter((m) => m === `${caPage}|0`).length, noRepeats(w10.sent.maps)], [1, []]);

  // I11 · a task FAILS while another is still pending: the pending one is
  // still read and stored before the run fails; the failed one's page is freed.
  const w11 = new World();
  const io11 = w11.io();
  w11.failNext = "Failed";
  const bad11 = await io11.startMaps([searchQuery("Philadelphia, PA")], 0, "US");
  await io11.fetchTask(bad11.url); // it has waited its one poll; the next read fails
  const good11 = await io11.startMaps([searchQuery("New York, NY")], 0, "US");
  await io11.markSearches([{ locality: "Philadelphia, PA", skip: 0 }, { locality: "New York, NY", skip: 0 }], "pending", null);
  const maps11 = (t: { id: string; url: string }, locality: string) => ({ kind: "maps" as const, ...t, at: T, skip: 0, items: [[locality, searchQuery(locality)] as [string, string]] });
  const s11 = { ...initialRunState(estimateRun("email", 1, { ready: 0, unenriched: 0 })), pending: [maps11(bad11, "Philadelphia, PA"), maps11(good11, "New York, NY")] };
  const a11 = await stepRun({ channel: "email", target: 1, state: s11 }, io11);
  eq("I11a the run keeps reading the task still in flight", [a11.status, a11.state.pending.map((t) => t.id), /^Stopping \(.*failed: Failed/.test(a11.state.label)], ["running", [good11.id], true]);
  eq("I11b the failed task's page is freed at once", w11.searchRows.get("Philadelphia, PA|0")?.status, "failed");
  const b11 = await stepRun({ channel: "email", target: 1, state: a11.state }, io11);
  eq("I11c then fails with the first error, the other result stored", [b11.status, b11.state.error, w11.searchRows.get("New York, NY|0")?.status, w11.places.has(pid(1))],
    ["failed", `Outscraper maps task ${bad11.id} failed: Failed`, "done", true]);

  // I12 · a read that THROWS is a read that saw nothing: bounded by the deadline, never a loop.
  const w12 = new World();
  const io12 = w12.io();
  io12.fetchTask = async () => {
    throw new Error("socket hang up");
  };
  const t12 = await io12.startMaps([searchQuery("New York, NY")], 0, "US");
  const s12 = { ...initialRunState(estimateRun("email", 1, { ready: 0, unenriched: 0 })), pending: [maps11(t12, "New York, NY")] };
  const a12 = await stepRun({ channel: "email", target: 1, state: s12 }, io12);
  eq("I12a inside the deadline it waits", [a12.status, a12.state.pending.length], ["running", 1]);
  w12.clock = T + 31 * 60_000;
  const b12 = await stepRun({ channel: "email", target: 1, state: a12.state }, io12);
  check("I12b past it, the run fails", b12.status === "failed" && /still pending after 30 minutes/.test(b12.state.error ?? ""), String(b12.state.error));

  // I13 · STORING a result throws: what was stored before it is not stored (or counted) twice.
  const w13 = new World();
  const io13 = w13.io();
  w13.places.set(pid(1), newCachedPlace(row(pid(1), { domain: "fx-roof-01.example" })));
  const m13 = await io13.startMaps([searchQuery("New York, NY")], 0, "US");
  const c13 = await io13.startContacts(["fx-roof-01.example"]);
  for (const t of [m13, c13]) await io13.fetchTask(t.url);
  const update13 = io13.updatePlaces;
  let throwOnce = true;
  io13.updatePlaces = async (patches) => {
    if (throwOnce) {
      throwOnce = false;
      throw new Error("database timeout");
    }
    return update13(patches);
  };
  const s13 = {
    ...initialRunState(estimateRun("email", 1, { ready: 0, unenriched: 0 })),
    pending: [maps11(m13, "New York, NY"), { kind: "contacts" as const, ...c13, at: T, skip: 0, items: [[pid(1), "fx-roof-01.example"] as [string, string]] }],
  };
  const a13 = await stepRun({ channel: "email", target: 1, state: s13 }, io13);
  eq("I13a the stored Maps task leaves the state; the one that failed to store stays", [a13.status, a13.state.pending.map((t) => t.kind), a13.state.spent.records], ["running", ["contacts"], 20]);
  const b13 = await stepRun({ channel: "email", target: 1, state: a13.state }, io13);
  eq("I13b next step it is stored, the Maps records counted once, and the run stops on the error",
    [b13.status, b13.state.spent.records, w13.places.get(pid(1))?.contactsAt !== null, b13.state.error], ["failed", 20, true, "database timeout"]);
  const w13c = new World();
  const io13c = w13c.io();
  const m13c = await io13c.startMaps([searchQuery("New York, NY")], 0, "US");
  await io13c.fetchTask(m13c.url);
  const save13c = io13c.savePlaces;
  let saveFails = true;
  io13c.savePlaces = async (rows, pages) => {
    if (saveFails) {
      saveFails = false;
      throw new Error("database timeout");
    }
    return save13c(rows, pages);
  };
  const s13c = { ...initialRunState(estimateRun("email", 1, { ready: 0, unenriched: 0 })), pending: [maps11(m13c, "New York, NY")] };
  const a13c = await stepRun({ channel: "email", target: 1, state: s13c }, io13c);
  const b13c = await stepRun({ channel: "email", target: 1, state: a13c.state }, io13c);
  eq("I13c a Maps result whose store throws is counted only once it is stored",
    [a13c.status, a13c.state.spent.records, b13c.status, b13c.state.spent.records, w13c.places.has(pid(1))], ["running", 0, "failed", 20, true]);

  // K6-K8 · one lead, many listings, through the real step and commit (the
  // World refuses a second ledger row for an address, as LeadExport does).
  const wk = new World();
  for (const p of [dupA, dupB, dupC]) wk.places.set(p.googlePlaceId, structuredClone(p));
  eq("K6 the estimate counts one address once", await tallyCache("email", 3, wk.io()), { ready: 2, unenriched: 0 });
  const k7a = await run(wk, "email", 1);
  const k7b = await run(wk, "email", 1);
  eq("K7a batch 1 sends the shared address from the best listing", [k7a.file?.placeIds, k7a.rows.map((r) => r[0])], [["fx-dup-a"], [DUP]]);
  eq("K7b batch 2 never sends it again — the next listing's own address instead", [k7b.status, k7b.file?.placeIds, k7b.rows.map((r) => r[0])], ["done", ["fx-dup-c"], ["office@dup-roof.example"]]);
  eq("K7c both addresses are in the ledger, once each", Array.from(wk.mailed).sort(), [DUP, "office@dup-roof.example"]);
  const wc = new World();
  const dial = (id: string, phone: string, reviews: number) =>
    place(id, { phone, reviewCount: reviews, phoneType: "landline", phoneTypeAt: T, contactsAt: T, contacts: {} });
  for (const p of [dial("fx-ph-a", "+1 212-555-0170", 90), dial("fx-ph-b", "(212) 555-0170", 80), dial("fx-ph-c", "+1 212-555-0171", 70)]) wc.places.set(p.googlePlaceId, p);
  const k8a = await run(wc, "calls", 1);
  const k8b = await run(wc, "calls", 1);
  eq("K8 calls: a number dialled in one file is never in a later one", [k8a.file?.placeIds, k8b.file?.placeIds], [["fx-ph-a"], ["fx-ph-c"]]);
}

// ── L · A step stays bounded ────────────────────────────────────────────────
/** `p`, or "TIMEOUT" after `ms` — so a check that would hang fails instead. */
function within<T>(p: Promise<T>, ms: number): Promise<T | "TIMEOUT"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<"TIMEOUT">((r) => (timer = setTimeout(() => r("TIMEOUT"), ms)))]).finally(() => clearTimeout(timer));
}
const never = <T,>(): Promise<T> => new Promise<T>(() => undefined);

async function bounds() {
  // L1 · the deadline itself
  let t0 = Date.now();
  eq("L1a a page that never arrives gives way to the fallback at the deadline", await within(withDeadline(never<string>(), 40, "empty"), 2000), "empty");
  check("L1b … on time", Date.now() - t0 < 1000, `${Date.now() - t0}ms`);
  eq("L1c a page that arrives in time wins", await withDeadline(Promise.resolve("page"), 1000, "empty"), "page");

  // L2 · a site that drips its body forever (fetchWebsitePage's own timeout
  // stops at the headers) cannot hold the scan, and the scan still completes.
  const home = { html: '<a href="/contact/">Contact</a> hi@fx-roof-93.example', text: "hi@fx-roof-93.example" };
  t0 = Date.now();
  const s93 = await within(scanSiteWith("https://fx-roof-93.example/", "Fixture Roofing 93", (url) => (url === "https://fx-roof-93.example/" ? Promise.resolve(home) : never()), extractOwnersRegex, 50), 3000);
  check("L2a a stalled contact page is cut off at the deadline", s93 !== "TIMEOUT" && Date.now() - t0 < 1500, `${Date.now() - t0}ms`);
  eq("L2b … keeping what the pages that loaded said", s93 === "TIMEOUT" ? null : s93.emails, [{ email: "hi@fx-roof-93.example", url: "https://fx-roof-93.example/" }]);
  const s94 = await within(scanSiteWith("https://fx-roof-94.example/", "Fixture Roofing 94", () => never(), extractOwnersRegex, 50), 3000);
  check("L2c a site where nothing ever arrives still yields a (blank) scan", s94 !== "TIMEOUT" && s94.emails.length === 0 && s94.owner === null);
  const p94 = place("fx-place-94", { website: "https://fx-roof-94.example/", domain: "fx-roof-94.example" });
  check("L2d … which is stored, so the site is never scanned again", s94 !== "TIMEOUT" && applyPatch(p94, applySiteScan(p94, s94, T)).siteScanAt === T);
  const s95 = await within(scanSiteWith("https://fx-roof-95.example/", "X", () => Promise.reject(new Error("ECONNRESET")), extractOwnersRegex, 50), 3000);
  check("L2e a page that errors reads as empty, not as a failed scan", s95 !== "TIMEOUT" && s95.pages.length === 0);
  check("L2f lead-io gives every page its end-to-end deadline",
    /scanSiteWith\(website, businessName, \(url\) => fetchWebsitePage\(url, SITE_TIMEOUT_MS\), extractOwnersRegex, SITE_TIMEOUT_MS\)/.test(read("src/lib/lead-io.ts")));

  // L3 · the free scans, the paid starts and the Maps search run SIDE BY
  // SIDE: a step takes the slowest of them, not their sum.
  const w = new World();
  const scanMe = mailable("fx-l3-a", "fx-l3-a.example", [["a@fx-l3-a.example", "yahoo", null]], { siteScanAt: null, siteScan: null, reviewCount: 90 });
  const lookMeUp = place("fx-l3-b", { reviewCount: 80 });
  for (const p of [scanMe, lookMeUp]) w.places.set(p.googlePlaceId, p);
  const io = w.io();
  const log: string[] = [];
  let open: () => void = () => undefined;
  const allStarted = new Promise<void>((r) => (open = r));
  const gated = <A extends unknown[], R>(name: string, fn: (...a: A) => Promise<R>) => async (...a: A): Promise<R> => {
    log.push(`start:${name}`);
    if (log.filter((l) => l.startsWith("start:")).length === 3) open();
    await within(allStarted, 1500); // sequential work would wait here in vain
    log.push(`end:${name}`);
    return fn(...a);
  };
  io.scanSite = gated("scan", io.scanSite);
  io.startContacts = gated("contacts", io.startContacts);
  io.startMaps = gated("maps", io.startMaps);
  const st = await stepRun({ channel: "email", target: 5, state: initialRunState(estimateRun("email", 5, { ready: 0, unenriched: 0 })) }, io);
  eq("L3a all three began before any finished", log.slice(0, 3).every((l) => l.startsWith("start:")) && log.length === 6, true);
  eq("L3b … and all three landed", [st.status, st.state.pending.map((t) => t.kind).sort(), st.state.spent.siteScans], ["running", ["contacts", "maps"], 1]);
}

// ── J · Source guards ───────────────────────────────────────────────────────
function srcFiles(dir = "src"): string[] {
  const out: string[] = [];
  for (const f of readdirSync(join(ROOT, dir))) {
    const p = `${dir}/${f}`;
    if (statSync(join(ROOT, p)).isDirectory()) out.push(...srcFiles(p));
    else if (/\.(ts|tsx)$/.test(f)) out.push(p);
  }
  return out;
}
const isClient = (f: string) => /^\s*["']use client["']/.test(read(f));
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");

/** Value imports only (`import type` is erased and ships nothing). */
function valueImports(file: string): string[] {
  const src = stripComments(read(file));
  const out: string[] = [];
  for (const m of Array.from(src.matchAll(/import\s+(type\s+)?[^'"]*?from\s+["']([^"']+)["']|import\s+["']([^"']+)["']/g))) {
    if (m[1]) continue;
    const spec = m[2] ?? m[3];
    let base: string | null = null;
    if (spec.startsWith("@/")) base = `src/${spec.slice(2)}`;
    else if (spec.startsWith(".")) base = relative(ROOT, resolve(ROOT, dirname(file), spec));
    if (!base) continue;
    const hit = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find((c) => {
      try {
        return statSync(join(ROOT, c)).isFile();
      } catch {
        return false;
      }
    });
    if (hit) out.push(hit);
  }
  return out;
}
function reachable(entry: string): Set<string> {
  const seen = new Set<string>([entry]);
  const stack = [entry];
  while (stack.length) for (const n of valueImports(stack.pop()!)) if (!seen.has(n)) seen.add(n), stack.push(n);
  return seen;
}

function guards() {
  const NEW_FILES = [
    "src/lib/lead-gen.ts",
    "src/lib/lead-csv.ts",
    "src/lib/lead-io.ts",
    "src/lib/outscraper.ts",
    "src/app/(dashboard)/outbound/lead-generator-card.tsx",
    ...srcFiles("src/app/api/leads"),
  ];
  check("J0 the new route files are all there", NEW_FILES.length === 10, NEW_FILES.join(", "));

  // The SDR flag: ONE constant decides whether the toggle and the panel show.
  const flag = /export const SDR_PANEL_ENABLED = (true|false);/.exec(read("src/lib/sdr-batches.ts"));
  check("J1a SDR_PANEL_ENABLED is one constant in sdr-batches.ts", !!flag);
  eq("J1b and it is false (the SDR program is paused)", flag?.[1], "false");
  const page = read("src/app/(dashboard)/call-queue/page.tsx");
  check("J1c page.tsx takes the flag from sdr-batches", /import \{ SDR_PANEL_ENABLED \} from "@\/lib\/sdr-batches";/.test(page));
  eq("J1d the SDR panel renders only behind the flag", page.match(/.*<SdrPanel\b.*/g)?.map((l) => l.trim()), ["{SDR_PANEL_ENABLED && sdrOpen && <SdrPanel />}"]);
  check("J1e so does its toggle", /\{SDR_PANEL_ENABLED && \(\s*<button[^]*?SDR batches\s*<\/button>\s*\)\}/.test(page));
  check("J1f the call queue no longer carries the Lead generator", !/LeadGenerator|lead-generator|Lead generator/.test(page));
  eq("J1g Outbound keeps it only behind its own flag", read("src/app/(dashboard)/outbound/page.tsx").match(/.*<LeadGeneratorCard\b.*/g)?.map((l) => l.trim()), ["{LEAD_LISTS_ENABLED && <LeadGeneratorCard />}"]);
  check("J1i and that flag is off", /export const LEAD_LISTS_ENABLED: boolean = false;/.test(read("src/lib/constants.ts")));
  const nav = read("src/components/dashboard/Sidebar.tsx");
  // The sidebar's sections, in the owner's order (2026-12-23): Home on top,
  // then finding clients, then fulfilling for them. Read off the list itself,
  // with the commented-out Dial Status line left out.
  const navOrder = nav
    .split("\n")
    .filter((l) => !l.trim().startsWith("//"))
    .join("\n")
    .match(/heading: "[^"]+"|label: "[^"]+"/g)
    ?.map((m) => (m.startsWith("heading") ? `[${m.slice(10, -1)}]` : m.slice(8, -1)))
    .join(" ");
  eq("J1h the nav is Home, then Find Clients, then Fulfillment, each in order", navOrder,
    "[Overview] Home [Find Clients] Cold Call Call Queue Outbound Broker [Fulfillment] Prospects Calendar CRM");
  check("J1h2 Outbound still opens /outbound", /\{ id: "outbound", label: "Outbound"[^\n]*href: "\/outbound" \}/.test(nav));
  check("J1j the SDR panel itself is untouched and still exported", /export function SdrPanel\(\)/.test(read("src/app/(dashboard)/call-queue/sdr-panel.tsx")));

  // Google Places stays exactly where it was; nothing new uses it.
  for (const f of NEW_FILES) check(`J2 no google-places import in ${f}`, !/google-places/.test(read(f)));

  // The key: server only.
  const all = srcFiles();
  const readers = all.filter((f) => /process\.env\.OUTSCRAPER_API_KEY/.test(read(f)));
  eq("J3a only outscraper.ts reads OUTSCRAPER_API_KEY", readers, ["src/lib/outscraper.ts"]);
  check("J3b nothing exposes it as NEXT_PUBLIC_", !all.some((f) => /NEXT_PUBLIC_OUTSCRAPER/.test(read(f))));
  const mentions = all.filter((f) => /OUTSCRAPER_API_KEY/.test(read(f)));
  check("J3c every file that names the key is a server module", mentions.every((f) => !isClient(f) && (f.startsWith("src/lib/") || f.startsWith("src/app/api/"))), mentions.join(", "));
  const clients = all.filter(isClient);
  check("J3d the scan sees the client components", clients.includes("src/app/(dashboard)/outbound/lead-generator-card.tsx") && clients.length > 10);
  const leaks = clients.filter((c) => { const r = reachable(c); return r.has("src/lib/outscraper.ts") || r.has("src/lib/lead-io.ts"); });
  eq("J3e no client component reaches outscraper.ts or lead-io.ts, even indirectly", leaks, []);
  for (const pure of ["src/lib/lead-gen.ts", "src/lib/lead-csv.ts"]) {
    const r = reachable(pure);
    check(`J3f ${pure} stays pure (no outscraper, prisma, owner-name, fetch module)`,
      !r.has("src/lib/outscraper.ts") && !r.has("src/lib/prisma.ts") && !r.has("src/lib/owner-name.ts") && !r.has("src/lib/website-analyzer.ts"));
  }
  const urlLeaks = clients.filter((c) => Array.from(reachable(c)).some((f) => /outscraper\.(com|cloud)/i.test(read(f))));
  eq("J4 no outscraper.com URL in any client file (or anything it imports)", urlLeaks, []);

  // Free scan only: no Firecrawl, no AI tier anywhere in the lead modules.
  for (const f of NEW_FILES) {
    const s = stripComments(read(f));
    check(`J5a ${f}: no firecrawl / openai / AI owner tier`, !/firecrawl|openai|extractOwnersAI|extractOwnersFromText|resolveOwnerFromWebsite|resolveOwnerViaSearch/i.test(s));
  }
  check("J5b lead-io uses the regex owner extractor and the native fetch", /extractOwnersRegex/.test(read("src/lib/lead-io.ts")) && /fetchWebsitePage/.test(read("src/lib/lead-io.ts")));

  // Routes: authenticated, user-scoped, bounded, never deleting.
  for (const f of srcFiles("src/app/api/leads")) {
    const s = read(f);
    check(`J6a ${f} checks the session`, /getServerSession\(authOptions\)/.test(s) && /Unauthorized/.test(s));
    check(`J6b ${f} never deletes`, !/\.delete(Many)?\(/.test(s) && !/DELETE FROM/i.test(s));
    check(`J6c ${f} never sleeps waiting on Outscraper`, !/setTimeout|setInterval|await new Promise/.test(s));
  }
  check("J6d lead modules never delete", ["src/lib/lead-io.ts", "src/lib/lead-gen.ts"].every((f) => !/\.delete(Many)?\(|DELETE FROM/i.test(read(f))));
  const step = read("src/app/api/leads/runs/[id]/step/route.ts");
  check("J6e the step route is bounded at 60s and holds the lease", /export const maxDuration = 60;/.test(step) && /acquireRun\(/.test(step));
  const start = read("src/app/api/leads/runs/route.ts");
  const gateAt = start.indexOf("startDecision(");
  check("J6f the start route checks the live balance before creating the run, and refuses", gateAt > 0 && gateAt < start.indexOf("prisma.leadRun.create(") && /fetchBalance\(\)/.test(start) && /status: 402/.test(start));
  check("J6g one running run per channel", /status: "running" \}/.test(start) && /status: 409/.test(start));
  const io = read("src/lib/lead-io.ts");
  check("J6h the ledger and the run finish in ONE transaction", /\$transaction\(async \(tx\) =>[\s\S]*tx\.leadExport\.createMany[\s\S]*tx\.leadRun\.updateMany/.test(io));
  check("J6i a ledger collision re-picks instead of exporting twice", /P2002/.test(io) && /"conflict"/.test(io));
  check("J6j a cached place is never overwritten on re-find", /leadPlace\.createMany\(\{ data: rows\.map\(\(r\) => \(\{ userId, \.\.\.r \}\)\), skipDuplicates: true \}\)/.test(io));
  check("J6k the card never links outside the app", !/href=\{?["'`]https?:/.test(read("src/app/(dashboard)/outbound/lead-generator-card.tsx")));

  // The migrations declare every field the schema does, with the same type:
  // the tables 20261028120000 created, plus the columns later ones ADDED (a
  // separate migration, so an already-applied one is never edited — no drift).
  const schema = read("prisma/schema.prisma");
  const LEAD_MIGRATIONS = ["20261028120000_lead_generator", "20261028130000_lead_export_email"];
  const sql = LEAD_MIGRATIONS.map((m) => read(`prisma/migrations/${m}/migration.sql`)).join("\n");
  const added = Array.from(sql.matchAll(/ALTER TABLE "(\w+)" ADD COLUMN\s+("\w+" [^;]+);/g));
  const SQL_TYPE: Record<string, string> = { String: "TEXT", Int: "INTEGER", Float: "DOUBLE PRECISION", DateTime: "TIMESTAMP(3)", Json: "JSONB" };
  for (const model of ["LeadPlace", "LeadSearch", "LeadRun", "LeadExport"]) {
    const body = new RegExp(`model ${model} \\{([\\s\\S]*?)\\n\\}`).exec(schema)?.[1] ?? "";
    const table = [
      new RegExp(`CREATE TABLE "${model}" \\(([\\s\\S]*?)\\n\\);`).exec(sql)?.[1] ?? "",
      ...added.filter((a) => a[1] === model).map((a) => `    ${a[2]}`),
    ].join("\n");
    check(`J7a ${model}: model and table both present`, body.length > 0 && table.length > 0);
    let fields = 0;
    for (const line of body.split("\n")) {
      const m = /^\s+(\w+)\s+(String|Int|Float|DateTime|Json)(\?)?(\s|$)/.exec(line);
      if (!m) continue;
      fields++;
      const want = `"${m[1]}" ${SQL_TYPE[m[2]]}${m[3] ? "" : " NOT NULL"}`;
      check(`J7b ${model}.${m[1]} → ${want}`, new RegExp(`${want.replace(/[()]/g, "\\$&")}(,| DEFAULT|$)`, "m").test(table), table.split("\n").find((l) => l.includes(`"${m[1]}"`)) ?? "missing");
    }
    const cols = (table.match(/^\s+"\w+" /gm) ?? []).length;
    eq(`J7c ${model}: no column in the SQL that the schema lacks`, cols, fields);
    for (const u of Array.from(body.matchAll(/@@(unique|index)\(\[([^\]]+)\]\)/g))) {
      const colsIdx = u[2].split(",").map((c) => c.trim());
      const name = `${model}_${colsIdx.join("_")}_${u[1] === "unique" ? "key" : "idx"}`;
      const stmt = `CREATE ${u[1] === "unique" ? "UNIQUE " : ""}INDEX "${name}" ON "${model}"(${colsIdx.map((c) => `"${c}"`).join(", ")});`;
      check(`J7d ${name}`, sql.includes(stmt));
    }
  }
  check("J7e the ledger is unique per (user, channel, place)", /@@unique\(\[userId, channel, googlePlaceId\]\)/.test(schema));
  check("J7e2 … and per (user, channel, email address), nullable so calls/LinkedIn rows never collide",
    /@@unique\(\[userId, channel, email\]\)/.test(schema) && /\n\s+email\s+String\?/.test(/model LeadExport \{([\s\S]*?)\n\}/.exec(schema)?.[1] ?? ""));
  const io2 = read("src/lib/lead-io.ts");
  check("J7e3 commitStep writes each email row's address and builds the file against those already sent",
    /mailedAddresses\(tx, userId\)/.test(io2) && /buildRunFile\(channel, places, torontoDateKey\(new Date\(\)\), batchNo, mailed\)/.test(io2) &&
    /file\.ledger\.map\(\(\{ googlePlaceId, email \}\) => \(\{ userId, channel, googlePlaceId, email, runId: run\.id \}\)\)/.test(io2));
  check("J7f the migration only creates — no DROP, no ALTER of an existing column", !/\bDROP\b|ALTER TABLE "(?!Lead)|ALTER COLUMN|^\s*DELETE\b|\bTRUNCATE\b|\bUPDATE "/im.test(sql.replace(/^--.*$/gm, "")));
  check("J7g the three SdrProspect columns stay declared (they are applied in the database)",
    /locality\s+String\?/.test(schema) && /phoneType\s+String\?\s+\/\/ "mobile"/.test(schema) && /reviewBand\s+String\?/.test(schema) &&
    statSync(join(ROOT, "prisma/migrations/20260929120000_sdr_prospect_phone_type/migration.sql")).isFile());

  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  eq("J8a npm run verify:leads", pkg.scripts["verify:leads"], "tsx scripts/verify-lead-generator.ts");
  check("J8b and verify:all runs it", /npm run verify:leads\b/.test(pkg.scripts["verify:all"]));
}

void (async () => {
  try {
    await engine();
  } catch (e) {
    failures.push(`I engine threw: ${e instanceof Error ? e.stack : String(e)}`);
  }
  try {
    await bounds();
  } catch (e) {
    failures.push(`L bounds threw: ${e instanceof Error ? e.stack : String(e)}`);
  }
  guards();
  if (failures.length > 0) {
    console.error(`\n✗ verify-lead-generator: ${failures.length} FAILED, ${pass} passed\n`);
    for (const f of failures) console.error(`  ✗ ${f}`);
    console.error("");
    process.exit(1);
  }
  console.log(`✓ verify-lead-generator: ${pass} assertions passed`);
})();
