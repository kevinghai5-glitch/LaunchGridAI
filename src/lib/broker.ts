// Broker: the weekend referral list. Which companies qualify, and what a row
// says about them. No IO here: broker-io.ts runs the searches and the site scan.
//
// Every fact on a row comes from a place the row names:
//   1. the company's LinkedIn page AS GOOGLE SHOWS IT (linkedin.com is never
//      fetched): name, size, city, founded year
//   2. the company's own website: decision maker, email, tools in use
//   3. for freight, the company's own federal filing: officers, email
//   4. an email finder, named on the row: email (broker-email.ts)
// Nothing is filled in from a guess. The one guess a row can carry, the likely
// email format, is kept in its own field and never leaves as an email.

import { linkedinSearchUrl } from "@/lib/lead-csv";
import { STATE_CODE_BY_NAME, domainOf, emailsInHtml, isLikelyPersonName, plausibleEmail } from "@/lib/lead-gen";
import { profileHandle, type SearchResult } from "@/lib/linkedin-leads";
import { CHANNELS } from "@/lib/pipeline";

// ---------------------------------------------------------------------------
// Lanes
// ---------------------------------------------------------------------------

export interface Lane {
  id: "msp" | "freight";
  label: string;
  /** What Google is asked for, one wording per round of cities. */
  terms: readonly string[];
  /** Words that say a company is in this lane. */
  match: RegExp;
}

export const LANES: readonly Lane[] = [
  {
    id: "msp",
    label: "IT services",
    terms: ['"managed IT services"', '"managed service provider"', '"IT support" "help desk"'],
    match:
      /\bmanaged (it|services?|security|service providers?)\b|\bMSPs?\b|\bIT (services?|support|consulting|outsourcing|solutions|management)\b|\bhelp ?desk\b|\bnetwork (management|operations|support|security|monitoring)\b|\bcyber ?security\b|\btechnology (services|solutions|consulting)\b/i,
  },
  {
    id: "freight",
    label: "Freight & 3PL",
    terms: ['"freight broker"', "3PL logistics", '"freight brokerage"'],
    match:
      /freight|\b3PLs?\b|third[- ]party logistics|\blogistics\b|truckload|\bLTL\b|\bFTL\b|drayage|intermodal|\btrucking\b|\btransportation (brokers?|brokerage|management|services)\b|supply ?chain/i,
  },
];
export type LaneId = Lane["id"];
export const laneOf = (id: string): Lane | undefined => LANES.find((l) => l.id === id);

/** The only size kept, as LinkedIn words it. */
export const BAND = "51-200";
export const NEWEST_FOUNDED = 2021;
export const DEFAULT_TARGET = 40;
export const MAX_TARGET = 100;

export function clampTarget(v: unknown): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(MAX_TARGET, Math.max(1, n)) : DEFAULT_TARGET;
}

/** The most Serper searches one run may spend. A company costs up to two (its
 *  website, then its email) on top of the searches that found it, so this is
 *  three per company asked for, plus a little. Serper's credits don't refill. */
// Up to three searches a company (website, who runs it, their address), plus
// the ones spent finding companies and on those that get left out.
export const searchCap = (target: number): number => 10 + 4 * clampTarget(target);

/** One status per company: the stage it is at in the Broker pipeline. */
export const STATUSES: readonly { id: string; label: string }[] = CHANNELS.broker.stages.map(({ id, label }) => ({ id, label }));
export const isStatus = (s: unknown): s is string => STATUSES.some((x) => x.id === s);

// ---------------------------------------------------------------------------
// Where to look
// ---------------------------------------------------------------------------

/** Business hubs in the US, biggest first. Canada isn't searched, and nobody
 *  there is emailed (owner ruling, 2027-01-01). */
export const CITIES: readonly string[] = [
  "New York, NY", "Chicago, IL", "Dallas, TX", "Atlanta, GA", "Houston, TX", "Los Angeles, CA", "Philadelphia, PA",
  "Boston, MA", "Washington, DC", "Minneapolis, MN", "Denver, CO", "Phoenix, AZ", "Charlotte, NC",
  "Nashville, TN", "Columbus, OH", "Indianapolis, IN", "Kansas City, MO", "Detroit, MI", "Tampa, FL", "Miami, FL",
  "Orlando, FL", "Jacksonville, FL", "Austin, TX", "San Antonio, TX", "St. Louis, MO", "Cincinnati, OH", "Cleveland, OH",
  "Pittsburgh, PA", "Baltimore, MD", "Seattle, WA", "Portland, OR", "San Diego, CA", "San Francisco, CA", "San Jose, CA",
  "Sacramento, CA", "Salt Lake City, UT", "Las Vegas, NV", "Memphis, TN", "Louisville, KY", "Milwaukee, WI", "Raleigh, NC",
  "Omaha, NE", "Oklahoma City, OK", "Richmond, VA", "Grand Rapids, MI", "Birmingham, AL", "Greenville, SC", "Buffalo, NY",
  "Des Moines, IA", "Newark, NJ", "Hartford, CT", "Tulsa, OK", "Boise, ID", "Madison, WI", "Knoxville, TN", "Charleston, SC",
  "Albuquerque, NM", "El Paso, TX",
];

const STATE_CODES = new Set(Object.values(STATE_CODE_BY_NAME));
const CANADA = new Set(["AB", "BC", "MB", "NB", "NL", "NT", "NS", "NU", "ON", "PE", "QC", "SK", "YT"]);
const STATE_NAME: Record<string, string> = {};
for (const [name, code] of Object.entries(STATE_CODE_BY_NAME)) {
  STATE_NAME[code] ??= name.replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\b(Of|And)\b/g, (w) => w.toLowerCase());
}
/** "TX" → "Texas". */
export const stateName = (code: string | null | undefined): string | null => (code ? (STATE_NAME[code] ?? null) : null);

export interface Find {
  locality: string;
  variant: number;
}

/** site:linkedin.com/company "managed IT services" Dallas Texas "51-200 employees" */
export function findQuery(lane: Lane, f: Find): string {
  const [city, code] = f.locality.split(",").map((x) => x.trim());
  return `site:linkedin.com/company ${lane.terms[f.variant]} ${city} ${stateName(code) ?? code} "${BAND} employees"`;
}

/** The next search nobody has run: one wording across every city, then the
 *  next wording. Null once every city has had every wording. */
export function nextFind(lane: Lane, done: readonly Find[]): Find | null {
  const did = new Set(done.map((d) => `${d.locality}|${d.variant}`));
  for (let variant = 0; variant < lane.terms.length; variant++) {
    const locality = CITIES.find((c) => !did.has(`${c}|${variant}`));
    if (locality) return { locality, variant };
  }
  return null;
}

// ---------------------------------------------------------------------------
// A search result → a company
// ---------------------------------------------------------------------------

const CORP_WORDS = new Set(["inc", "incorporated", "llc", "ltd", "limited", "corp", "corporation", "co", "company", "lp", "llp", "plc", "pllc", "the"]);

/** The words of a company name that tell it apart: no "Inc", no "LLC". */
export function nameTokens(name: string): string[] {
  const all = name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’.]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const core = all.filter((t) => !CORP_WORDS.has(t));
  return core.length ? core : all;
}

/** One company, one key: "Cloud Tech Services, Inc." and "cloud tech services"
 *  are the same company. */
export const nameKey = (name: string): string => nameTokens(name).join("");

/** The canonical page for a linkedin.com/company link, or null for anything
 *  else on LinkedIn (a job, a post, a person). Used to label a link, never to
 *  fetch it. */
export function linkedinCompanyUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (!/(^|\.)linkedin\.com$/i.test(u.hostname)) return null;
    const m = /^\/company\/([^/?#]+)\/?(?:about\/?)?$/i.exec(u.pathname);
    return m ? `https://www.linkedin.com/company/${decodeURIComponent(m[1]).toLowerCase()}` : null;
  } catch {
    return null;
  }
}

/** Google wraps some LinkedIn results in its own redirect. The result is still
 *  the company's page; only its address is hidden. */
const isGoogleWrap = (url: string): boolean => /^https:\/\/www\.google\.com\/goto\?/i.test(url);

/** "BrightPath Technology | Managed IT & Cybersecurity" → "BrightPath
 *  Technology". Null for a title Google cut short: half a name is not a name. */
export function companyName(title: string): string | null {
  // LinkedIn names sometimes carry zero-width characters. They break a search.
  const t = title.replace(/[\u200B-\u200D\u2060\uFEFF]/g, "").replace(/\s+/g, " ").trim();
  if (!t || /(\.\.\.|…)$/.test(t)) return null;
  const name = t.split(/ \| | [-–—] /)[0].trim();
  if (!name || name.length > 80 || /\bon LinkedIn\b|\bhiring\b/i.test(name) || /^(LinkedIn|领英)$/i.test(name)) return null;
  return name;
}

/** "51-200" from "… 51-200 employees. Headquarters …"; LinkedIn's own bands. */
export function bandIn(text: string): string | null {
  const m = /\b(\d[\d,]*)\s*[-–]\s*(\d[\d,]*)\s+employees\b/i.exec(text);
  if (m) return `${m[1].replace(/,/g, "")}-${m[2].replace(/,/g, "")}`;
  if (/\b10,?001\+\s+employees\b/i.test(text)) return "10001+";
  return null;
}

export interface Place {
  city: string | null;
  state: string | null;
  country: "US" | "CA";
}

const END = "(?=\\.\\s|\\.$|\\s*\\.\\.\\.|\\s*…|$)";
const HQ_CITY = new RegExp(`Headquarters:\\s*([^,]{2,40}?),\\s*([A-Za-z][A-Za-z .]{1,30}?)${END}`, "i");
const HQ_ONLY = new RegExp(`Headquarters:\\s*([A-Za-z][A-Za-z ]{1,30}?)${END}`, "i");

/** "Headquarters: Dallas, Texas." → Dallas, TX, US. Null when the snippet shows
 *  no headquarters, or one outside the US and Canada. */
export function placeIn(text: string): Place | null {
  const m = HQ_CITY.exec(text);
  const region = (m ? m[2] : (HQ_ONLY.exec(text)?.[1] ?? "")).trim();
  if (!region) return null;
  const bare = region.replace(/\./g, "");
  const code = bare.length === 2 && STATE_CODES.has(bare.toUpperCase()) ? bare.toUpperCase() : STATE_CODE_BY_NAME[region.toLowerCase()];
  if (code) return { city: m ? m[1].trim() : null, state: code, country: CANADA.has(code) ? "CA" : "US" };
  // "United States, USA": a country, and no city anybody could use.
  if (/^(usa|us|united states( of america)?)$/i.test(bare)) return { city: null, state: null, country: "US" };
  if (/^canada$/i.test(bare)) return { city: null, state: null, country: "CA" };
  return null;
}

/** A company in Canada: its headquarters are there, or its site is a .ca, which
 *  only somebody in Canada can have. Never added to a list, and never emailed.
 *  `country` is "CA" for Canada; California is a `state`. */
export const inCanada = (c: { country: string; domain?: string | null }): boolean => c.country === "CA" || Boolean(c.domain?.toLowerCase().endsWith(".ca"));
/** The same of a federal filing, by the province it gives. */
export const isProvince = (code: string | null | undefined): boolean => CANADA.has((code ?? "").toUpperCase());

export const foundedIn = (text: string): number | null => {
  const y = Number(/\bFounded:?\s*(\d{4})\b/i.exec(text)?.[1]);
  return y >= 1800 && y <= 2100 ? y : null;
};

export const industryIn = (text: string): string | null => /\bIndustry:\s*([^.]{3,70})\./i.exec(text)?.[1]?.trim() ?? null;

// Industries the list never takes. Checked against the company's NAME and its
// stated INDUSTRY only: an IT firm that lists hospitals among its customers is
// still an IT firm.
const SKIP: readonly [string, RegExp][] = [
  ["healthcare", /\bhealth ?care\b|\bhealth\b|\bhospitals?\b|\bmedical\b|\bclinics?\b|\bpharma\w*|\bdental\b|\bnursing\b/i],
  ["financial services", /\bfinancial\b|\bbank(s|ing)?\b|\bwealth\b|\bmortgage\b|\bcredit union\b|\binvestment/i],
  ["insurance", /\binsurance\b/i],
  ["legal", /\blaw (firm|practice|office)s?\b|\blegal\b|\battorneys?\b/i],
  ["advertising and marketing", /\badvertising\b|\bmarketing\b|\b(pr|seo|creative|digital|media) agenc(y|ies)\b/i],
  ["government services", /\bgovernment\b|\bfederal\b|\bpublic sector\b|\bdefen[cs]e\b|\bmilitary\b/i],
];

/** Which skip-list industry this is, or null. */
export function skippedIndustry(name: string, industry: string | null): string | null {
  const text = `${name} . ${industry ?? ""}`;
  return SKIP.find(([, re]) => re.test(text))?.[0] ?? null;
}

export interface CompanyHit {
  nameKey: string;
  name: string;
  band: string;
  city: string | null;
  state: string | null;
  country: "US" | "CA";
  founded: number | null;
  industry: string | null;
  linkedinUrl: string | null;
  /** The text all of the above was read from. */
  snippet: string;
}

/** One Google result for a LinkedIn company page → the company, or why it is
 *  left out. Null for a result that isn't a company page at all. */
export function companyFromResult(r: SearchResult): { company: CompanyHit } | { drop: string } | null {
  const linkedinUrl = linkedinCompanyUrl(r.url);
  if (!linkedinUrl && !isGoogleWrap(r.url)) return null;
  const name = companyName(r.title);
  if (!name || !nameKey(name)) return null;
  const text = `${r.description} ${r.subtitle ?? ""}`.replace(/\s+/g, " ").trim();

  const band = bandIn(text);
  if (band !== BAND) return { drop: "size" };
  const place = placeIn(text);
  if (!place) return { drop: "place" };
  if (inCanada(place)) return { drop: "canada" };
  const founded = foundedIn(text);
  if (founded !== null && founded > NEWEST_FOUNDED) return { drop: "tooNew" };
  const industry = industryIn(text);
  const skip = skippedIndustry(r.title, industry);
  if (skip) return { drop: `skip:${skip}` };

  return { company: { nameKey: nameKey(name), name, band, ...place, founded, industry, linkedinUrl, snippet: `${r.title} — ${text}`.slice(0, 600) } };
}

/** True when what Google showed says the company is in the lane. A company
 *  whose LinkedIn snippet doesn't is left out there and then, before a search
 *  or a page fetch is spent on it. */
export const laneShown = (lane: Lane, c: Pick<CompanyHit, "name" | "snippet">): boolean => lane.match.test(`${c.name} ${c.snippet}`);

// ---------------------------------------------------------------------------
// The company's website
// ---------------------------------------------------------------------------

/** "Cloud Tech Services, Inc." Dallas Texas */
export function siteQuery(c: Pick<CompanyHit, "name" | "city" | "state">): string {
  // A trailing acronym ('Example Services "ES"') would have to match word for word.
  const name = c.name.replace(ACRONYM_TAIL, "").replace(/["“”]/g, "").replace(/\s+/g, " ").trim();
  return [`"${name}"`, c.city, stateName(c.state)].filter(Boolean).join(" ");
}

const ACRONYM_TAIL = /\s*["“(][^"”)]{1,12}["”)]\s*$/;

/** A company's name the way people write it: no quotes, no trailing acronym,
 *  no "Inc". "Example IT Group, Inc." → "Example IT Group". */
export function plainName(name: string): string {
  const bare = name
    .replace(ACRONYM_TAIL, "")
    .replace(/["“”]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(?<=[a-z0-9)])[,\s]+(inc|incorporated|llc|l\.l\.c|ltd|limited|corp|corporation|co|company|lp|llp)\.?$/i, "")
    .trim();
  return bare || name.trim();
}

// Sites that write ABOUT companies. Their address never matches a company's
// name, so they'd never be picked anyway; listed so that stays true if one
// ever does.
const NOT_THEIR_SITE =
  /(^|\.)(crunchbase|zoominfo|signalhire|rocketreach|apollo|dnb|bloomberg|glassdoor|indeed|ziprecruiter|clutch|g2|capterra|manta|mapquest|chamberofcommerce|cloudtango|leadiq|datanyze|owler|pitchbook|cbinsights|craft|inc|builtin|comparably|wikipedia|opencorporates|bizapedia|buzzfile|kompass|thomasnet|trustpilot|goodfirms|upcity|growjo|lusha|contactout|carriersource|freightwaves|ttnews|prnewswire|businesswire|globenewswire|bizjournals|forbes|reddit|medium|github|apple|amazon|microsoft|crn|theorg|zippia)\.[a-z.]+$|\.gov$/i;

const LABEL_EXTRAS = /^(the|go|get|team|my|we|try|hello)|(inc|llc|corp|co|group|usa|us|it|tech|online|hq|global)$/g;

/** How a web address relates to a company name: "address" when the name is in
 *  it (cloudtechservices.com for Cloud Tech Services), "initials" when it is
 *  the name's initials (tql.com for Total Quality Logistics), else null. */
export function addressMatch(host: string, name: string): "address" | "initials" | null {
  const tokens = nameTokens(name);
  const squash = tokens.join("");
  const label = (host.replace(/^www\./, "").split(".").slice(-2, -1)[0] ?? "").replace(/-/g, "");
  if (!label || !squash) return null;
  for (const l of Array.from(new Set([label, label.replace(LABEL_EXTRAS, "")]))) {
    if (l.length < 3) continue;
    if (l === squash) return "address";
    // The address is the start of the name: "brightpathtech" for BrightPath
    // Technology, "northtech" for Northtech Partners.
    if (l.length >= 5 && squash.startsWith(l)) return "address";
    // The name is the start of the address: "harlowit" for Harlow.
    if (squash.length >= 5 && l.startsWith(squash)) return "address";
  }
  if (tokens.length >= 3 && label === tokens.map((t) => t[0]).join("")) return "initials";
  return null;
}

export type SiteHow = "address" | "linkedin" | "named" | "initials";

export interface SiteHit {
  website: string;
  /** address: the name is in it. linkedin: it is the name of their LinkedIn
   *  page. named: part of the name is in it and Google's result names the
   *  company. initials: the name's initials, in two results. */
  how: SiteHow;
  /** Read off the LinkedIn result in the same search, when there is one. */
  linkedinUrl: string | null;
  industry: string | null;
}

/** The company's own website among the results of siteQuery, likeliest first.
 *  Only a site whose address carries the company's name counts, and broker-io
 *  still reads each one (siteIsTheirs) before anything on it is believed. A
 *  wrong site would put the wrong people on the row. */
export function sitesFromResults(results: readonly SearchResult[], c: Pick<CompanyHit, "name" | "nameKey"> & { linkedinUrl?: string | null }): SiteHit[] {
  let linkedinUrl: string | null = null;
  let industry: string | null = null;
  for (const r of results) {
    const li = linkedinCompanyUrl(r.url);
    const shown = li && companyName(r.title);
    if (!li || linkedinUrl || !shown || nameKey(shown) !== c.nameKey) continue;
    linkedinUrl = li;
    // "Cloud Tech Services, Inc. IT Services and IT Consulting. Dallas, Texas 1,350 followers."
    const rest = r.description.startsWith(shown) ? r.description.slice(shown.length).replace(/^\.?\s*/, "") : "";
    industry = /^([A-Z][A-Za-z,&/ -]{3,70})\.\s+[^.]*?\d[\d,.]*[KM]?\+?\s+followers/.exec(rest)?.[1]?.trim() ?? null;
  }
  // "linkedin.com/company/charterts" → "charterts": companies tend to use their
  // web address as their LinkedIn name.
  const slug = (/\/company\/([^/?#]+)/i.exec(c.linkedinUrl ?? linkedinUrl ?? "")?.[1] ?? "").replace(/[^a-z0-9]/gi, "").toLowerCase();
  const lead = nameTokens(c.name)[0] ?? "";
  const rootOf = (url: string): string | null => {
    const host = domainOf(url);
    return host && !NOT_THEIR_SITE.test(host) ? host.split(".").slice(-2).join(".") : null;
  };
  const listings = new Map<string, number>();
  for (const r of results) {
    const root = rootOf(r.url);
    if (root) listings.set(root, (listings.get(root) ?? 0) + 1);
  }
  const hosts = new Map<string, { how: SiteHow; count: number; website: string; listed: boolean }>();
  for (const r of results) {
    if (linkedinCompanyUrl(r.url)) continue;
    const host = domainOf(r.url);
    const root = rootOf(r.url);
    if (!host || !root) continue;
    const label = root.split(".")[0].replace(/-/g, "");
    // Part of the name in the address counts only when Google's result names
    // the company and it is the site's own front page, or the site comes up
    // twice. A directory's page about them is neither.
    const partly = (): boolean =>
      lead.length >= 5 && label.includes(lead) && pageNames(`${r.title} ${r.description}`, c.name) && ((listings.get(root) ?? 0) >= 2 || /^\/?$/.test(new URL(r.url).pathname));
    const how: SiteHow | null = addressMatch(root, c.name) ?? (slug.length >= 4 && label === slug ? "linkedin" : partly() ? "named" : null);
    if (!how) continue;
    const seen = hosts.get(root) ?? { how, count: 0, website: `https://${root}/`, listed: false };
    seen.count++;
    // Keep the address the way Google first lists it (with or without www).
    if (host === root && !seen.listed) Object.assign(seen, { website: `${new URL(r.url).origin}/`, listed: true });
    hosts.set(root, seen);
  }
  // The name in the address first; initials last, and only in two results.
  const order: readonly SiteHow[] = ["address", "linkedin", "named", "initials"];
  const all = Array.from(hosts.values()).filter((h) => h.how !== "initials" || h.count >= 2);
  return order.flatMap((how) => all.filter((h) => h.how === how)).map((h) => ({ website: h.website, how: h.how, linkedinUrl, industry }));
}
export const websiteFromResults = (...of: Parameters<typeof sitesFromResults>): SiteHit | null => sitesFromResults(...of)[0] ?? null;

/** LinkedIn is never fetched. broker-io asks this before every page. */
export function mayFetch(url: string): boolean {
  try {
    return !/(^|\.)linkedin\.com$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Reading their site
// ---------------------------------------------------------------------------

export interface SitePage {
  url: string;
  html: string;
  text: string;
}

const ENTITIES: Record<string, string> = { amp: "&", nbsp: " ", quot: '"', apos: "'", lt: "<", gt: ">", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", middot: "·", bull: "•" };

/** A page as the lines a reader sees: block tags end a line, inline tags don't. */
export function linesOf(html: string): string[] {
  return html
    .replace(/<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1>/gi, "\n")
    .replace(/<!--[\s\S]*?-->/g, "\n")
    .replace(/<br\s*\/?>|<\/?(p|div|li|ul|ol|h[1-6]|tr|td|th|table|section|article|header|footer|main|aside|nav|figure|figcaption|blockquote|dl|dt|dd|form|address)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/** True when the page names the company. */
export function pageNames(pageText: string, name: string): boolean {
  const tokens = nameTokens(name);
  if (!tokens.length) return false;
  const words = pageText.toLowerCase().replace(/&/g, " and ").replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, " ");
  if (` ${words} `.includes(` ${tokens.join(" ")} `)) return true;
  // "BrightPath" on LinkedIn, "Bright Path" on the site.
  const squash = tokens.join("");
  return squash.length >= 8 && words.replace(/ /g, "").includes(squash);
}

// Titles, best first. COO and President only count when nobody above is named.
const RANKS: readonly [RegExp, number][] = [
  [/\bceo\b|\bchief executive( officer)?\b/i, 1],
  [/\b(co-?)?founders?\b/i, 2],
  [/\b(co-?)?owners?\b|\bproprietor\b/i, 3],
  [/\bpresident\b/i, 4],
  [/\bcoo\b|\bchief operating officer\b/i, 5],
];
const VICE = /\bvice\b|\b[sea]?vp\b/i;
const NOT_A_TITLE = /\b(assistant|office of|team|our|your|meet|about|leadership|management|staff|board|message|from|letter|welcome|former|retired|late|become|join|with|why|how|get|contact|learn)\b/i;
// The only words a leader's title is made of. Anything else in it (a company
// name, a department) means the line is about something else: "President of
// Sales", or a customer's "CEO, Other Corp" in a testimonial.
const TITLE_WORDS = new Set(
  "ceo chief executive officer president founder founders cofounder co owner owners coowner operator chairman chairwoman chair of the board managing director partner principal coo operating and proprietor general manager".split(" ")
);
const STAFF_TITLE =
  /\b(chief|officer|president|founder|owner|director|manager|partner|principal|vp|head of|lead|engineer|technician|specialist|coordinator|consultant|administrator|analyst|executive|supervisor|dispatcher|broker|accountant|controller|counsel|representative|associate|architect|developer|recruiter|c[a-z]o)\b/i;

const short = (line: string): boolean => line.length <= 70 && line.split(" ").length <= 9 && !/[.!?]$/.test(line);

/** "President & CEO" → rank 1. Null for anything that isn't purely a leader's
 *  title at THIS company. */
export function leaderRank(line: string, company: string): number | null {
  if (!short(line) || NOT_A_TITLE.test(line)) return null;
  const hits = RANKS.filter(([re]) => re.test(line)).map(([, rank]) => rank);
  if (!hits.length) return null;
  const rank = Math.min(...hits);
  if (rank === 4 && VICE.test(line)) return null;
  const own = new Set(nameTokens(company));
  const key = nameKey(company);
  const words = line
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’.]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  // "Harbor IT" for HarborIT: the company's own name, spaced differently.
  spaced: for (let i = 0; key && i < words.length; i++) {
    for (let j = i + 2; j <= Math.min(words.length, i + 5); j++) {
      if (words.slice(i, j).join("") !== key) continue;
      words.splice(i, j - i);
      break spaced;
    }
  }
  const extra = words.filter((w) => !TITLE_WORDS.has(w) && !own.has(w) && !CORP_WORDS.has(w) && !["at", "vice"].includes(w));
  return extra.length ? null : rank;
}

const isTitleLine = (line: string): boolean => short(line) && STAFF_TITLE.test(line) && !NOT_A_TITLE.test(line);

/** "JANE DOE, MBA" → "Jane Doe"; null when the line isn't a person's name. */
export function personLine(line: string): string | null {
  const bare = line
    .replace(/\s*[("“][^)"”]{1,20}[)"”]\s*/g, " ")
    .replace(/,\s*(MBA|CPA|CISSP|PMP|PE|PhD|Ph\.D\.|JD|Esq\.?|Jr\.?|Sr\.?|II|III|CTP|CTB|CCIM)\b\.?/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  const cased = bare === bare.toUpperCase() ? bare.toLowerCase().replace(/(^|[\s'’-])[a-z]/g, (c) => c.toUpperCase()) : bare;
  return isLikelyPersonName(cased) && !STAFF_TITLE.test(cased) ? cased : null;
}

export interface Person {
  name: string;
  title: string;
  /** The page that names them. */
  url: string;
}

const INLINE = /^(.{4,40}?)\s*(?:,|\||–|—|-|:)\s+(.{2,60})$/;
/** Praise ends right above a customer's name, or starts right under it. */
const quoted = (above: string | undefined, below: string | undefined): boolean => /["”]$/.test(above ?? "") || /^["“]/.test(below ?? "");
const OTHER_COMPANY = /^.{2,60}\b(inc|llc|corp|corporation|ltd|co|company|group|enterprises|industries|holdings|associates)\.?$/i;

/** Everyone a page names with a job title: a name on one line and the title on
 *  the next (or the other way round, when a block starts with the title), and
 *  "Jane Doe, CEO" on one line. */
export function peopleOn(page: SitePage): Person[] {
  const lines = linesOf(page.html);
  const out: Person[] = [];
  // "Jo Example, Service Manager": a name and a title on one line.
  const inline = lines.map((l, n) => {
    if (quoted(lines[n - 1], lines[n + 1])) return null;
    const m = INLINE.exec(l);
    const name = m && personLine(m[1]);
    return name && m && isTitleLine(m[2]) ? { name, title: m[2], url: page.url } : null;
  });
  const kind = lines.map((l, n) => (inline[n] ? "O" : personLine(l) ? "N" : isTitleLine(l) ? "T" : "O"));
  let i = 0;
  while (i < lines.length) {
    if (kind[i] === "O") {
      const both = inline[i];
      if (both) out.push(both);
      i++;
      continue;
    }
    // A run of name and title lines. Whichever kind opens it sets the order.
    let end = i;
    while (end < lines.length && kind[end] !== "O") end++;
    const [first, second] = kind[i] === "N" ? ["N", "T"] : ["T", "N"];
    for (let j = i; j < end; ) {
      if (kind[j] === first && kind[j + 1] === second && j + 1 < end) {
        const [n, t] = first === "N" ? [j, j + 1] : [j + 1, j];
        // "Jo Example / CEO / Other Corp" is a customer being quoted.
        if (!OTHER_COMPANY.test(lines[j + 2] ?? "") && !quoted(lines[j - 1], lines[j + 2])) out.push({ name: personLine(lines[n]) as string, title: lines[t], url: page.url });
        j += 2;
      } else j++;
    }
    i = end;
  }
  return out;
}

const sameName = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** The decision maker a site names: the CEO, else a founder, else an owner,
 *  else the President, else the COO. Null when the best title has two different
 *  names against it. A wrong name is worse than none. */
export function leaderAmong(people: readonly Person[], company: string): Person | null {
  const ranked = people
    .map((p) => ({ p, rank: leaderRank(p.title, company) }))
    .filter((x): x is { p: Person; rank: number } => x.rank !== null);
  if (!ranked.length) return null;
  const best = Math.min(...ranked.map((x) => x.rank));
  const top = ranked.filter((x) => x.rank === best).map((x) => x.p);
  const names = top.filter((p, i) => top.findIndex((q) => sameName(q.name, p.name)) === i);
  // Founders and owners come in pairs; two CEOs or two Presidents is a misread.
  if (names.length > 1 && !(best === 2 || best === 3)) return null;
  return names.length <= 3 ? names[0] : null;
}

// The last part of an address that is a leadership, team or about page.
const LEADER_PAGE =
  /^((our|the|meet|meet-the|meet-our)-)?(leadership|leaders|management|executives?|team|people|staff|founders?|ceo|owners?)(-team|-members)?(\.html?|\.php|\.aspx)?$|^(about|about-us|who-we-are|company|our-company|our-story|story|history|our-history)(\.html?|\.php|\.aspx)?$/i;
const NOT_A_PAGE = /\.(pdf|jpe?g|png|gif|webp|svg|zip|docx?|xml)$/i;
/** Leadership and team pages before the looser "about" and "company" ones. */
const looseness = (u: string): number => (/leader|team|management|executive|people|staff|founder|ceo|owner/i.test(u) ? 0 : 1);

/** `href`, when it is a leadership-type page of this site not read yet. */
function leaderPage(href: string, origin: URL, seen: Set<string>): string | null {
  let u: URL;
  try {
    u = new URL(href, origin);
  } catch {
    return null;
  }
  const host = origin.hostname.replace(/^www\./, "");
  if (u.hostname.replace(/^www\./, "") !== host || !/^https?:$/.test(u.protocol)) return null;
  // The last part of the address has to BE a leadership or team page, not
  // merely contain the word ("/server-management/" is a service).
  const parts = u.pathname.split("/").filter(Boolean);
  if (parts.length === 0 || parts.length > 3 || !LEADER_PAGE.test(parts[parts.length - 1]) || NOT_A_PAGE.test(u.pathname)) return null;
  u.search = "";
  u.hash = "";
  const url = u.toString();
  const key = url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  if (seen.has(key)) return null;
  seen.add(key);
  return url;
}

const seenSet = (already: readonly string[]): Set<string> => new Set(already.map((u) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")));
const originOf = (website: string): URL | null => {
  try {
    return new URL(website);
  } catch {
    return null;
  }
};

/** Other pages of the same site that tend to name the leadership, from the
 *  links on a page already read. */
export function leaderLinks(html: string, website: string, already: readonly string[], most = 4): string[] {
  const origin = originOf(website);
  if (!origin) return [];
  const seen = seenSet(already);
  const out: string[] = [];
  for (const m of Array.from(html.matchAll(/href\s*=\s*["']([^"'#]+)["']/gi))) {
    const url = leaderPage(m[1], origin, seen);
    if (url) out.push(url);
  }
  return out.sort((x, y) => looseness(x) - looseness(y)).slice(0, most);
}

/** The same, from the site's own sitemap. `maps` are further sitemaps it
 *  points to that list pages (not posts or products). */
export function sitemapLinks(xml: string, website: string, already: readonly string[], most = 4): { pages: string[]; maps: string[] } {
  const origin = originOf(website);
  if (!origin) return { pages: [], maps: [] };
  const host = origin.hostname.replace(/^www\./, "");
  const seen = seenSet(already);
  const pages: string[] = [];
  const maps: string[] = [];
  const index = /<sitemap\b/i.test(xml);
  for (const m of Array.from(xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi))) {
    const loc = m[1].replace(/&amp;/g, "&");
    if (index && /\.xml(\.gz)?($|\?)/i.test(loc)) {
      const u = originOf(loc);
      if (u && u.hostname.replace(/^www\./, "") === host && !/post|blog|news|product|categor|tag|author|image|video|portfolio|event|job|career/i.test(u.pathname) && !/\.gz/i.test(loc)) maps.push(u.toString());
      continue;
    }
    const url = leaderPage(loc, origin, seen);
    if (url) pages.push(url);
  }
  return { pages: pages.sort((x, y) => looseness(x) - looseness(y)).slice(0, most), maps: maps.slice(0, 2) };
}

/** Addresses leadership pages usually live at, for a site whose links and
 *  sitemap gave none. */
export function leaderGuesses(website: string, already: readonly string[]): string[] {
  const origin = originOf(website);
  if (!origin) return [];
  const seen = seenSet(already);
  return ["/leadership", "/team", "/our-team", "/about/leadership", "/about-us/leadership", "/company/leadership", "/about/team", "/about-us/our-team", "/leadership-team", "/meet-the-team", "/about", "/about-us"].flatMap(
    (path) => leaderPage(path, origin, seen) ?? []
  );
}

/** Pages of their own site that tend to print an address, not read yet. */
export function addressPages(website: string, already: readonly string[]): string[] {
  const origin = originOf(website);
  if (!origin) return [];
  const seen = seenSet(already);
  const key = (u: string): string => u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  return ["/contact", "/contact-us", "/about", "/about-us", "/team", "/our-team", "/leadership", "/company", "/privacy", "/privacy-policy", "/news"]
    .map((path) => new URL(path, origin.origin).toString())
    .filter((u) => mayFetch(u) && !seen.has(key(u)));
}

// ---------------------------------------------------------------------------
// More ways a page, or a Google result, says who runs the company
// ---------------------------------------------------------------------------

const NAME_RE = "[A-Z][a-zA-Z'’-]+(?: [A-Z]\\.)?(?: (?:(?:de|van|von|del|la) )?[A-Z][a-zA-Z'’-]+){1,2}";
const TW = "(?:[Cc]o-?[Ff]ounder|[Ff]ounder|CEO|[Cc]hief [Ee]xecutive(?: [Oo]fficer)?|[Pp]resident|[Oo]wner)";
const TITLE_RE = `${TW}(?:(?: and | & |\\/|, | \\+ )${TW})*`;
// "Jo Example, CEO of Example IT" · "Jo Example is our founder"
const S_NAME_FIRST = new RegExp(
  `(${NAME_RE})(,?) (?:(is|serves as|has served as|currently serves as|became) )?(?:(the|our|its) )?(${TITLE_RE})(?: (?:of|at|for) ([^,.;:()|]{2,60}))?`,
  "g"
);
// "our CEO, Jo Example" · "Example IT's president Jo Example"
const S_TITLE_FIRST = new RegExp(`(${TITLE_RE}),? (${NAME_RE})`, "g");
// "founded in 2004 by Jo Example and Sam Sample"
const S_FOUNDED_BY = new RegExp(
  `(?:[Ff]ounded|[Cc]o-founded|[Ss]tarted|[Ee]stablished|[Ll]aunched)(?: in \\d{4})?(?: in [A-Z][A-Za-z .]{2,30}?)? by (${NAME_RE})(?: (?:and|&) (${NAME_RE}))?`,
  "g"
);

// "Jo Example founded Example IT in 2004"
const S_FOUNDED = new RegExp(`(${NAME_RE}) (?:(?:[Cc]o-)?founded|started|established) ([^.;:()|]{2,60})`, "g");
// "Jo serves as CEO at Example IT": what follows a first name
const S_INTRO = new RegExp(`^ (?:is|serves as|has served as|currently serves as) (?:(the|our|its) )?(${TITLE_RE})(?: (?:of|at|for) ([^,.;:()|]{2,60}))?`);

/** Words that stand before a place, never before a person: "in the Example River". */
const BEFORE_A_PLACE = /\b(the|in|at|near|across|along|around|outside|through|visiting)\s+$/i;

/** "Meet Jo Example" → "Jo Example": a capitalised word can ride in front. */
function nameFrom(raw: string): string | null {
  const whole = personLine(raw);
  if (whole) return whole;
  const words = raw.split(" ");
  return words.length >= 3 ? personLine(words.slice(1).join(" ")) : null;
}

const flat = (s: string): string => s.toLowerCase().replace(/&/g, " and ").replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** People a piece of text says run THIS company, in so many words. `ours` is
 *  true for the company's own pages, where "our CEO" means theirs. A bare
 *  "Jo Example, CEO" is not enough: on a company's site that is as often a
 *  customer being quoted. */
export function saidLeaders(text: string, company: string, url: string, ours: boolean): Person[] {
  const out: Person[] = [];
  const own = nameTokens(company).join(" ");
  const add = (rawName: string, title: string): void => {
    const name = nameFrom(rawName);
    if (name && flat(name) !== own && leaderRank(title, company) !== null) out.push({ name, title: title.replace(/^[a-z]/, (ch) => ch.toUpperCase()), url });
  };
  for (const m of Array.from(text.matchAll(S_NAME_FIRST))) {
    const [whole, rawName, comma, verb, det, title, org] = m;
    const start = m.index ?? 0;
    if (BEFORE_A_PLACE.test(text.slice(Math.max(0, start - 20), start))) continue;
    // "…in the Example River our CEO and his wife…" is two parts of a sentence
    // that happen to touch. "Jo Example, our CEO, …" is one, closed off after.
    if (det && !verb && !(comma && (org || /^\s*([,.;:!?)|–—-]|who\b|$)/.test(text.slice(start + whole.length))))) continue;
    const theirs = org ? pageNames(org, company) || (ours && /^the (company|firm|business)\b/i.test(org)) : ours && /^(our|its)$/i.test(det ?? "");
    if (theirs) add(rawName, title);
  }
  for (const m of Array.from(text.matchAll(S_TITLE_FIRST))) {
    const before = text.slice(Math.max(0, (m.index ?? 0) - 90), m.index ?? 0);
    const said = flat(before);
    const theirs = (own && (said.endsWith(own) || said.endsWith(`${own}s`))) || (ours && /\b(our|its|the company['’]?s|company['’]?s)\s+$/i.test(before));
    if (theirs) add(m[2], m[1]);
  }
  for (const m of Array.from(text.matchAll(S_FOUNDED_BY))) {
    const sentence = text.slice(Math.max(0, (m.index ?? 0) - 120), m.index ?? 0).split(/[.!?]\s/).pop() ?? "";
    const theirs = pageNames(sentence, company) || (ours && (!sentence.trim() || /\b(we|our|company|firm|business|was|were)\b/i.test(sentence)) && !/\b[A-Z][a-z]+ (was|were) $/.test(sentence));
    if (!theirs) continue;
    add(m[1], "Founder");
    if (m[2]) add(m[2], "Founder");
  }
  for (const m of Array.from(text.matchAll(S_FOUNDED))) {
    const theirs = (own && `${flat(m[2])} `.startsWith(`${own} `)) || (ours && /^(the|our) (company|firm|business)\b/i.test(m[2]));
    if (theirs) add(m[1], "Founder");
  }
  return out;
}

/** A name as a heading, then a line about them by first name: "Jo Example" /
 *  "Jo serves as CEO at Example IT, bringing…". */
export function introduced(page: SitePage, company: string): Person[] {
  const lines = linesOf(page.html);
  return lines.flatMap((line, i) => {
    const name = personLine(line);
    const about = lines[i + 1] ?? "";
    const first = name?.split(" ")[0] ?? "";
    const m = name && about.startsWith(`${first} `) ? S_INTRO.exec(about.slice(first.length)) : null;
    if (!name || !m || !(m[3] ? pageNames(m[3], company) : /^(our|its)$/.test(m[1] ?? "")) || leaderRank(m[2], company) === null) return [];
    return [{ name, title: m[2].replace(/^[a-z]/, (ch) => ch.toUpperCase()), url: page.url }];
  });
}

/** People named in a page's structured data: an organisation's founder, or a
 *  person with a job title. */
export function jsonLdPeople(html: string, company: string, url: string): Person[] {
  const out: Person[] = [];
  const add = (rawName: unknown, title: string): void => {
    const name = typeof rawName === "string" ? personLine(rawName.trim()) : null;
    if (name && leaderRank(title, company) !== null) out.push({ name, title, url });
  };
  const list = (v: unknown): unknown[] => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
  const nameOf = (v: unknown): unknown => (typeof v === "string" ? v : v && typeof v === "object" ? (v as { name?: unknown }).name : undefined);
  const walk = (node: unknown, depth: number): void => {
    if (depth > 8 || !node || typeof node !== "object") return;
    if (Array.isArray(node)) return void node.forEach((n) => walk(n, depth + 1));
    const o = node as Record<string, unknown>;
    for (const f of [...list(o.founder), ...list(o.founders)]) add(nameOf(f), "Founder");
    if (list(o["@type"]).includes("Person") && typeof o.jobTitle === "string") {
      const org = nameOf(o.worksFor);
      if (typeof org !== "string" || pageNames(org, company)) add(o.name, o.jobTitle.trim());
    }
    for (const v of Object.values(o)) walk(v, depth + 1);
  };
  for (const m of Array.from(html.matchAll(/<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi))) {
    try {
      walk(JSON.parse(m[1]), 0);
    } catch {
      // Not valid JSON: nothing to read.
    }
  }
  return out;
}

/** The Google search for who runs a company: LinkedIn profiles, read from
 *  Google's results. LinkedIn itself is never fetched. */
export const leaderQuery = (c: Pick<CompanyHit, "name">): string => `site:linkedin.com/in "${plainName(c.name)}" CEO OR founder OR owner OR president`;

const SITE_TAIL = /\s*[|·–—-]\s*(LinkedIn|领英|ZoomInfo|RocketReach|The Org|Crunchbase|SignalHire|Apollo(\.io)?|ContactOut|LeadIQ|Lusha|Datanyze|Owler)\s*$/i;

interface Profile {
  name: string;
  /** The headline in its smallest parts: "Dad", "CEO at Example", "Coach". */
  parts: string[];
  /** Whole statements the result makes: "CEO at Example IT". */
  says: string[];
  /** Google's own line for the profile: the job they hold now. */
  job: { title: string; company: string } | null;
  /** Where the result lists them as working now. */
  at: string[];
}

/** "Jo Example - CEO - Example IT | LinkedIn" → who, and what the result says
 *  they are and where. The same shape directory pages use. */
function profileOf(r: SearchResult): Profile | null {
  const title = r.title.replace(/\s+/g, " ").replace(SITE_TAIL, "").trim();
  const cut = / [-–—] /.exec(title);
  if (!cut) return null;
  const rawName = title.slice(0, cut.index).trim();
  const name = nameFrom(rawName.split(/,|\(/)[0].trim());
  if (!name) return null;
  const description = r.description.replace(/\s+/g, " ").replace(/・/g, "·").trim();
  const headlines = [title.slice(cut.index + cut[0].length).replace(/\s*(\.{3}|…)\s*$/, "").trim()];
  const at: string[] = [];
  // LinkedIn's own summary: "Jo Example. Headline. Example IT Some University.
  // Tulsa, Oklahoma." The headline is whole here, and where they work follows.
  if (description.startsWith(`${rawName}. `)) {
    const rest = description.slice(rawName.length + 2);
    const from = rest.startsWith(headlines[0]) ? Math.max(0, headlines[0].length - 1) : 0;
    const end = rest.indexOf(". ", from);
    if (end > 0) {
      headlines.push(rest.slice(0, end));
      at.push(rest.slice(end + 2).split(". ")[0]);
    }
  }
  const coarse = headlines.flatMap((h) => h.split(/\s*[|·•]\s*|\s+[-–—]\s+/)).map((x) => x.trim()).filter(Boolean);
  const parts = Array.from(new Set(coarse.flatMap((x) => [x, ...x.split(/\s*,\s*|\s+\/\s+/)]).map((x) => x.trim()).filter(Boolean)));
  const says = [...parts];
  // "CEO | Example IT" · "CEO, Example IT": a bare title, then where.
  for (const list of [coarse, parts]) for (let i = 0; i + 1 < list.length; i++) says.push(`${list[i]} at ${list[i + 1]}`);
  const sub = (r.subtitle ?? "").split(" · ").map((x) => x.trim());
  const job = sub.length === 3 && sub[1] && sub[2] ? { title: sub[1], company: sub[2] } : null;
  if (sub.length === 2 && sub[1]) at.push(sub[1]);
  // "Jo Example · Director at Example IT · View mutual connections"
  for (const piece of description.split(" · ").slice(0, 3)) if (piece.length <= 90) says.push(piece.trim());
  const first = description.split(/ · |\. (?=[A-Z])/)[0].trim();
  if (first) says.push(first);
  // "Experience: Example IT" is where they work now.
  const listed = /Experience: ([^·]{2,80}?)(?= ·|$)/.exec(description)?.[1]?.trim();
  if (listed) at.push(listed);
  // "Experience. CEO. Example IT. Jan 1997 - Present": the job they hold now.
  const now = /Experience[.·:]?\s+([^.·]{2,60})\.\s+([^·]{2,80}?)\.\s+[A-Z][a-z]{2} \d{4} - Present/.exec(description);
  if (now) says.push(`${now[1].trim()} at ${now[2].trim()}`);
  return { name, parts, says, job, at };
}

/** Words half the companies in these lanes carry. They don't tell two apart. */
const SHARED_WORDS = new Set(
  "it technology technologies tech solutions services service systems system group network networks networking computer computers consulting consultants managed management msp support data digital cloud cyber security global international usa america american partners logistics freight transport transportation trucking brokerage brokers broker carriers express shipping supply chain 3pl".split(" ")
);
const STATES = Object.values(STATE_NAME).map((name) => name.toLowerCase());
/** Areas LinkedIn names after a city over the state line. */
const AREAS: Record<string, readonly string[]> = { CA: ["bay area"], CT: ["new york"], KS: ["kansas city"], MD: ["washington dc"], NJ: ["new york"], VA: ["washington dc"] };

/** The words that put a person near a company: its city, its state, and the
 *  big cities of that state ("Greater Dallas Area" never says Texas). */
function placesNear(c: { city?: string | null; state?: string | null }): string[] {
  const hubs = c.state ? CITIES.filter((x) => x.endsWith(`, ${c.state}`)).map((x) => x.split(",")[0]) : [];
  return [c.city, stateName(c.state), ...hubs, ...(AREAS[c.state ?? ""] ?? [])].filter((x): x is string => Boolean(x)).map((x) => x.toLowerCase());
}

/** What a company answers to in a Google result. */
export interface KnownAs {
  name: string;
  city?: string | null;
  state?: string | null;
  /** Its LinkedIn page: people often list the company under that page's name
   *  ("Example Computer Services") rather than the name it trades under. */
  linkedinUrl?: string | null;
  /** Its web address, once known. A profile that links to it works there. */
  domain?: string | null;
}

/** Who runs the company, from Google results. A result counts when:
 *    - Google's own line for a LinkedIn profile gives a leader's title at this
 *      company (and if that line gives another job, or another company, the
 *      person is passed over whatever their headline says), or
 *    - the result says it in so many words: "CEO at Example IT", or
 *    - the headline gives a leader's title and the result lists this company
 *      as where they work now, or links to its website, or
 *    - a page says it in a sentence: "Example IT CEO Jo Example said…".
 *  And the company has to be this one, not a namesake. When the name has one
 *  telling word ("Example IT"), or the result gives a longer name ("Example IT
 *  Compliance"), the result also has to place the person near it, or link to
 *  its website. A name of three words or more ("Example Network Consulting")
 *  passes when the result shows no state at all.
 *  The source is the page Google showed. LinkedIn is never fetched. */
export function leaderFromResults(results: readonly SearchResult[], c: KnownAs): Person | null {
  const own = nameKey(c.name);
  const slug = (/\/company\/([^/?#]+)/i.exec(c.linkedinUrl ?? "")?.[1] ?? "").replace(/[^a-z0-9]+/gi, " ").trim();
  const alias = slug.length >= 8 && nameKey(slug) !== own ? slug : null;
  const isCompany = (text: string): boolean => pageNames(text, c.name) || (alias !== null && pageNames(text, alias));
  const rank = (say: string): number | null => leaderRank(say, c.name) ?? (alias ? leaderRank(say, alias) : null);
  const best = (list: readonly string[]): string | null =>
    list
      .map((say) => ({ say, at: rank(say) }))
      .filter((x): x is { say: string; at: number } => x.at !== null)
      .sort((x, y) => x.at - y.at)[0]?.say ?? null;
  /** "CEO at Example IT" → "CEO". */
  const titleOnly = (say: string): string => {
    const want = rank(say);
    for (const tail of [/\s+(?:at|@)\s+.*$/i, /\s*[,|–—]\s+.*$/, /\s+(?:of|for)\s+.*$/i]) {
      const t = say.replace(tail, "").trim();
      if (t && t !== say && rank(t) === want) return t;
    }
    return say;
  };
  const domain = (c.domain ?? "").toLowerCase();
  const words = nameTokens(c.name);
  const known = new Set(words.concat(alias ? nameTokens(alias) : []));
  const oneWord = sharedName(c.name);
  const places = placesNear(c);
  const people: Person[] = [];
  for (const r of results) {
    const everything = `${r.title} ${r.description} ${r.subtitle ?? ""}`.replace(/\s+/g, " ").toLowerCase();
    const linksHere = domain.length >= 6 && everything.includes(domain);
    const placed = !places.length || linksHere || places.some((place) => everything.includes(place));
    if (oneWord && !placed && (words.length < 3 || STATES.some((state) => everything.includes(state)))) continue;
    const handle = profileHandle(r.url);
    // On LinkedIn, only a person's profile. Company pages, posts and jobs say nothing about who runs it.
    if (!handle && !mayFetch(r.url)) continue;
    const url = handle ? `https://www.linkedin.com/in/${encodeURIComponent(handle)}` : r.url;
    const p = profileOf(r);
    if (p && nameKey(p.name) !== own) {
      let said: string | null = null;
      if (p.job) {
        // Google's line is the job they hold now. Elsewhere, or another job here, settles it.
        if (!placed && nameTokens(p.job.company).some((w) => !known.has(w) && !SHARED_WORDS.has(w))) continue;
        if (!isCompany(p.job.company) || !RANKS.some(([re]) => re.test(p.job?.title ?? "")) || VICE.test(p.job.title)) continue;
        said = rank(p.job.title) !== null ? p.job.title : null;
      }
      said = said ?? best(p.says.filter(isCompany));
      if (!said && (linksHere || p.at.some(isCompany))) said = best(p.parts);
      if (said) {
        people.push({ name: p.name, title: titleOnly(said), url });
        continue;
      }
      if (handle) continue;
    }
    people.push(...saidLeaders(`${r.title}. ${r.description}`, c.name, url, false));
  }
  return leaderAmong(people, c.name);
}

/** Web addresses a company probably uses, tried for free before a search is
 *  paid for: its name run together, the name of its LinkedIn page, its first
 *  word. None is taken on the address alone: the page there has to pass
 *  isTheirSite. */
export function siteGuesses(c: Pick<CompanyHit, "name" | "country"> & { linkedinUrl?: string | null }): string[] {
  const tokens = nameTokens(c.name);
  const squash = tokens.join("");
  const slug = (/\/company\/([^/?#]+)/i.exec(c.linkedinUrl ?? "")?.[1] ?? "").replace(/[^a-z0-9]/gi, "").toLowerCase();
  const labels: string[] = [];
  if (/^[a-z0-9]{5,40}$/.test(squash)) labels.push(squash);
  if (/^[a-z0-9]{5,40}$/.test(slug) && slug !== squash) labels.push(slug);
  if (tokens.length >= 2 && /^[a-z0-9]{6,}$/.test(tokens[0])) labels.push(tokens[0]);
  const endings = c.country === "CA" ? ["com", "ca"] : ["com"];
  // Never LinkedIn's own address, whatever the company is called.
  return labels.flatMap((label) => endings.map((ending) => `https://${label}.${ending}/`)).filter((url) => mayFetch(url));
}

/** True when a name has only one word that tells it apart ("Example", "Example
 *  IT"): other businesses answer to it too. */
const sharedName = (name: string): boolean => nameTokens(name).filter((w) => !SHARED_WORDS.has(w)).length < 2;

/** True when a site that was read is this company's. It has to name them. When
 *  the name is one other businesses share, that isn't enough: it also has to be
 *  in the lane, and show the company's own city or state. `shown` is what
 *  Google's results say about that site, which counts as well. A site that
 *  didn't load stands when its address carries the name. "summit.com" is only
 *  the shared word of "Summit Logistics", so that isn't enough. */
export function siteIsTheirs(pages: readonly SitePage[], c: Pick<CompanyHit, "name" | "city" | "state"> & { domain?: string | null }, lane: Lane, how: string | null, shown = ""): boolean {
  const read = pages.map((p) => `${p.text}\n${linesOf(p.html).join("\n")}`).join("\n");
  if (pages.length && !pageNames(read, c.name)) return false;
  // Checked in full when it was guessed (isTheirSite).
  if (how === "guessed") return true;
  const tokens = nameTokens(c.name);
  const label = (c.domain ?? "").split(".").slice(-2)[0].replace(/-/g, "");
  const whole = how === "address" && (!sharedName(c.name) || (tokens.length > 1 && label !== "" && !tokens.includes(label)));
  if (!pages.length && whole) return true;
  if (!sharedName(c.name)) return pages.length > 0;
  const words = `${read}\n${shown}`;
  if (!pageNames(words, c.name) || !lane.match.test(words)) return false;
  const lower = ` ${words.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  const says = (place: string): boolean => lower.includes(` ${place.replace(/[^a-z0-9]+/g, " ").trim()} `);
  const places = placesNear(c);
  if (!places.length || places.some(says) || (c.state && new RegExp(`,\\s*${c.state}\\b|\\b${c.state}\\.?,? \\d{5}\\b`).test(words))) return true;
  // A longer name ("Example Network Consulting") passes when no state is shown at all.
  return tokens.length >= 3 && !STATES.some(says);
}

const PARKED = /\b(domain (name )?(is )?for sale|buy this domain|this domain (is|may be) (for sale|available)|domain parking|parked (free|domain)|hugedomains|sedo|afternic|godaddy auctions)\b/i;

/** True when the page at a guessed address is this company's: it names them,
 *  it is in the lane, it shows their own city or state (so a company of the
 *  same name somewhere else is never taken for them), and it isn't a parked
 *  address. */
export function isTheirSite(pageWords: string, c: Pick<CompanyHit, "name" | "city" | "state">, lane: Lane): boolean {
  if (!pageNames(pageWords, c.name) || !lane.match.test(pageWords) || PARKED.test(pageWords)) return false;
  const esc = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const state = stateName(c.state);
  return Boolean(
    (c.city && new RegExp(`\\b${esc(c.city)}\\b`, "i").test(pageWords)) ||
      (state && new RegExp(`\\b${esc(state)}\\b`, "i").test(pageWords)) ||
      (c.state && new RegExp(`\\b${esc(c.state)}\\.?,? \\d{5}\\b`).test(pageWords))
  );
}

// Tools that hold the kind of company data micro1 licenses. `html` is the tool
// loading on their own site; `text` is the site naming it.
const STACK: readonly { name: string; html?: RegExp; text?: RegExp }[] = [
  { name: "Slack", html: /\bslack\.com\/|slack-edge\.com/i, text: /\bSlack\b/ },
  { name: "Microsoft Teams", text: /\b(Microsoft|MS) Teams\b/i },
  { name: "Microsoft 365", text: /\b(Microsoft|Office) 365\b|\b[MO]365\b/i },
  { name: "Google Workspace", text: /\bGoogle Workspace\b|\bG Suite\b/i },
  { name: "Jira", html: /atlassian\.net|jira\.com/i, text: /\bJira\b/i },
  { name: "Confluence", text: /\bConfluence\b/ },
  { name: "HubSpot", html: /js\.hs-scripts\.com|hs-analytics\.net|hsforms\.(com|net)|hubspot\.com|hs-banner\.com/i, text: /\bHubSpot\b/i },
  { name: "Salesforce", html: /\bforce\.com|salesforce\.com|pardot\.com/i, text: /\bSalesforce\b/i },
  { name: "Zendesk", html: /zdassets\.com|zendesk\.com/i, text: /\bZendesk\b/i },
  { name: "Freshdesk", html: /freshdesk\.com|freshworks\.com|freshchat/i, text: /\bFresh(desk|service|works)\b/i },
  { name: "Intercom", html: /widget\.intercom\.io|intercomcdn\.com/i },
  { name: "Drift", html: /js\.driftt\.com/i },
  { name: "ConnectWise", html: /connectwise\.com|screenconnect\.com/i, text: /\bConnectWise\b/i },
  { name: "Autotask", html: /autotask\.net/i, text: /\bAutotask\b/i },
  { name: "Datto", html: /datto\.com/i, text: /\bDatto\b/ },
  { name: "Kaseya", html: /kaseya\.(com|net)/i, text: /\bKaseya\b/i },
  { name: "NinjaOne", html: /ninjaone\.com|ninjarmm\.com/i, text: /\bNinja(One|RMM)\b/i },
  { name: "HaloPSA", html: /halopsa\.com/i, text: /\bHalo ?PSA\b/i },
  { name: "ServiceNow", html: /service-now\.com|servicenow\.com/i, text: /\bServiceNow\b/i },
  { name: "Zoho", html: /zoho\.(com|eu)|zohopublic\.com/i, text: /\bZoho\b/ },
  { name: "Pipedrive", html: /pipedrive\.com/i, text: /\bPipedrive\b/i },
  { name: "monday.com", html: /monday\.com/i },
  { name: "Asana", text: /\bAsana\b/ },
  { name: "McLeod", text: /\bMcLeod (Software|PowerBroker|LoadMaster)\b|\bMcLeod TMS\b/i },
  { name: "MercuryGate", html: /mercurygate\.(com|net)/i, text: /\bMercuryGate\b/i },
  { name: "Turvo", html: /turvo\.com/i, text: /\bTurvo\b/ },
  { name: "Revenova", html: /revenova\.com/i, text: /\bRevenova\b/i },
  { name: "Tai TMS", html: /tai-software\.com|taicloud\.net/i, text: /\bTai (TMS|Software)\b/ },
  { name: "Aljex", html: /aljex\.com/i, text: /\bAljex\b/i },
  { name: "DAT", html: /\bdat\.com/i, text: /\bDAT (One|Power|iQ|Freight|Load ?Board)\b/ },
  { name: "Truckstop", html: /truckstop\.com/i, text: /\bTruckstop\b/i },
  { name: "project44", html: /project44\.com/i, text: /\bproject44\b/i },
  { name: "FourKites", html: /fourkites\.com/i, text: /\bFourKites\b/i },
  { name: "MacroPoint", html: /macropoint\.com/i, text: /\bMacro ?Point\b/i },
  { name: "Descartes", html: /descartes\.com/i, text: /\bDescartes\b/ },
  { name: "Samsara", html: /samsara\.com/i, text: /\bSamsara\b/ },
];

export interface StackSignal {
  name: string;
  /** The page it shows on. */
  url: string;
}

export function stackOn(pages: readonly SitePage[]): StackSignal[] {
  const read = pages.map((p) => ({ url: p.url, html: p.html, words: linesOf(p.html).join("\n") }));
  const out: StackSignal[] = [];
  for (const tool of STACK) {
    const page = read.find((p) => (tool.html?.test(p.html) ?? false) || (tool.text?.test(p.words) ?? false));
    if (page) out.push({ name: tool.name, url: page.url });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Email
// ---------------------------------------------------------------------------

const lettersOf = (s: string): string => s.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "");

const NOT_THE_NAME = /^(dr|mr|mrs|ms|miss|mx|jr|sr|ii|iii|iv)\.?$/i;
const AFTER_A_NAME = /^(v|mba|msc|cpa|cfa|cfp|cissp|cism|cisa|ceh|pmp|pe|phd|jd|md|esq|sphr|ctp|ctb|ccim|ccie|ccna|ccnp|cscp|cltd|mcse|itil)$/i;
/** The words of a person's own name: no "Dr.", no "Jr." or "III", no "MBA".
 *  "Jo Example Jr., MBA" → Jo, Example. */
export function nameWords(name: string): string[] {
  const words = name.split(/[\s,"]+/).filter((w) => w && !NOT_THE_NAME.test(w));
  while (words.length > 2 && AFTER_A_NAME.test(words[words.length - 1].replace(/\./g, ""))) words.pop();
  return words;
}

/** Every usual way a name becomes the first half of a work address. */
export function localParts(name: string): Record<string, string> {
  const words = nameWords(name);
  const first = lettersOf(words[0] ?? "");
  const last = lettersOf(words[words.length - 1] ?? "");
  if (!first || !last || words.length < 2) return {};
  const f = first[0];
  const l = last[0];
  return {
    "first.last": `${first}.${last}`,
    flast: `${f}${last}`,
    first: first,
    firstlast: `${first}${last}`,
    "f.last": `${f}.${last}`,
    firstl: `${first}${l}`,
    first_last: `${first}_${last}`,
    "first-last": `${first}-${last}`,
    last: last,
    lastf: `${last}${f}`,
    "last.first": `${last}.${first}`,
  };
}

/** The format an address was built in, given whose it is. */
export function formatOf(email: string, name: string): string | null {
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  return Object.entries(localParts(name)).find(([, v]) => v === local)?.[0] ?? null;
}

const sameDomain = (email: string, domain: string): boolean => email.toLowerCase().endsWith(`@${domain.toLowerCase()}`);

// An address written so a scraper misses it: "jo [at] acme [dot] com".
const AT_WORD = "\\s*[\\[({]\\s*at\\s*[\\])}]\\s*";
const DOT_WORD = "(?:\\.|\\s*[\\[({]\\s*dot\\s*[\\])}]\\s*)";
const SPELLED_OUT = new RegExp(`([a-z0-9][a-z0-9._%+-]{0,40})${AT_WORD}([a-z0-9-]{1,40}(?:${DOT_WORD}[a-z0-9-]{1,40}){1,3})`, "gi");

/** Every address a page shows: mailto links, plain text, and the ones spelled
 *  out with [at] and [dot]. Nothing here is made up: each is on the page. */
export function addressesIn(html: string): string[] {
  const out = new Set(emailsInHtml(html));
  const text = html.replace(/<[^>]+>/g, " ");
  for (const m of Array.from(text.matchAll(SPELLED_OUT))) {
    const email = `${m[1]}@${m[2].replace(new RegExp(DOT_WORD, "gi"), ".")}`.toLowerCase();
    if (plausibleEmail(email)) out.add(email);
  }
  return Array.from(out);
}

/** Inboxes that belong to a desk, not a person. */
const ROLE_WORDS = new Set(
  "info sales support contact hello hi admin office team hr jobs careers career billing accounts accounting payable receivable marketing press media privacy legal help helpdesk service services customer customerservice dispatch quotes quote ops operations compliance security abuse noc webmaster postmaster orders claims tech it mail email inquiries inquiry general web news newsletter no noreply reply human resources".split(" ")
);

/** The format an address is plainly built in, read from its shape alone:
 *  jane.doe@ can only be first.last. An address with no separator (jdoe@,
 *  jane@) could be several formats, so it says nothing. Desk inboxes say
 *  nothing either. */
export function shapeFormat(email: string): string | null {
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  const parts = local.split(/[._-]/);
  if (parts.length !== 2 || parts.some((part) => !/^[a-z]+$/.test(part) || ROLE_WORDS.has(part))) return null;
  const sep = local[parts[0].length];
  if (parts[0].length === 1 && parts[1].length >= 2) return sep === "." ? "f.last" : null;
  if (parts[0].length < 2 || parts[1].length < 2) return null;
  return sep === "." ? "first.last" : sep === "_" ? "first_last" : "first-last";
}

export interface PublishedEmail {
  email: string;
  /** The page that shows it. */
  url: string;
}

const GREETING = /^(hi|hey|ask|email|call|contact|meet|talk|reach|text|message|about)\b/i;
/** Everyone who works there, as far as these pages say: a name with a job
 *  title, or right above an address. Customers are quoted on the home page, so
 *  it only counts when it is all there is (`home` is its place in the list). */
export function namesOn(pages: readonly SitePage[], home = 0): string[] {
  const inner = pages.filter((_, i) => i !== home);
  const names = (inner.length ? inner : pages).flatMap((p) => {
    const lines = linesOf(p.html);
    const above = lines.flatMap((line, i) => (/\S@\S+\.\S/.test(line) ? lines.slice(Math.max(0, i - 2), i) : []));
    return peopleOn(p).map((x) => x.name).concat(above.flatMap((line) => (GREETING.test(line) ? [] : (personLine(line) ?? []))));
  });
  return Array.from(new Set(names));
}

/** First names that are the same one, when neither starts with the other. */
const NICKNAMES =
  "alex alexander alexandra xander|al alan albert alfred|andy drew andrew|ben benny benjamin|bill billy will willy william|bob bobby rob robby robert|chris christopher kris kristopher|chuck charlie charles|cindy cynthia|dan danny daniel|dave david|debbie deborah debra|ed eddie ned ted edward|frank francis franklin|gabe gabriel|gene eugene|geoff jeff geoffrey jeffrey|greg gregg gregory|hank harry henry|jackie jacqueline|jake jacob|jen jenny jennifer|jerry gerald gerard|jim jimmy jamie james|joe joey joseph|john jack johnny jon jonathan|kate kathy cathy katherine catherine kathryn|ken kenny kenneth|larry lawrence|lenny leo leonard|lou louis lewis|liz beth betty lisa elizabeth|maggie peggy meg margaret|manny manuel emanuel emmanuel|marty martin|matt matthew mathew|mike mick mickey michael|nate nathan nathaniel|nick nicky nicholas nicolas|pat patty trish patrick patricia|pete peter|phil philip phillip|randy randall|rick ricky rich dick richard|ron ronny ronnie ronald|sal salvatore|sam sammy samuel samantha|sandy sandra|steve steven stephen|sue susan|ted teddy theodore|terry terrence terence|tom tommy thomas|tony anthony|vicky victoria|vince vinny vincent|zach zack zachary"
    .split("|")
    .map((set) => set.split(" "));
const sameFirst = (a: string, b: string): boolean => a.startsWith(b) || b.startsWith(a) || NICKNAMES.some((set) => set.includes(a) && set.includes(b));
/** "Mike Reed" and "Michael J. Reed" are one person. "Mark Reed" and "Mary
 *  Reed" are two. */
function samePerson(a: string, b: string): boolean {
  const [[x = "", ...xs], [y = "", ...ys]] = [a, b].map((name) => nameWords(name).map(lettersOf));
  return Boolean(x && y) && sameFirst(x, y) && (ys.includes(xs[xs.length - 1]) || xs.includes(ys[ys.length - 1]));
}

/** The formats, the surest first. Only the whole name can't be a colleague's. */
const WHOLE_NAME: readonly string[] = ["first.last", "firstlast", "first_last", "first-last", "last.first"];
const sureness = (format: string): number => (WHOLE_NAME.includes(format) ? 0 : format === "first" || format === "last" ? 2 : 1);

/** True when an address that fits this person fits somebody else who works
 *  there as well: mike@ for Mike Reed, when there is a Mike Jones. */
export function someoneElses(email: string, name: string, people: readonly string[]): boolean {
  const format = formatOf(email, name);
  if (format && WHOLE_NAME.includes(format)) return false;
  return people.some((who) => formatOf(email, who) !== null && !samePerson(who, name));
}

/** The decision maker's own address among those a site publishes: at the
 *  company's domain, and built from their name, the whole name first. Somebody
 *  else's address, one that could be (`people` are the others there), or
 *  info@, is not theirs. */
export function emailFor(name: string, domain: string, published: readonly PublishedEmail[], people: readonly string[] = []): PublishedEmail | null {
  const theirs = published.flatMap((found) => {
    const format = sameDomain(found.email, domain) && !someoneElses(found.email, name, people) ? formatOf(found.email, name) : null;
    return format ? [{ found, sure: sureness(format) }] : [];
  });
  return theirs.sort((a, b) => a.sure - b.sure)[0]?.found ?? null;
}

/** "Jane Doe" "@acme.com" */
export function emailQuery(name: string, domain: string): string {
  // First and last name only: a middle initial in quotes hides most results.
  const words = nameWords(name);
  const who = words.length > 2 ? `${words[0]} ${words[words.length - 1]}` : words.join(" ");
  return `"${who}" "@${domain}"`;
}

/** The decision maker's address in Google's results for emailQuery: only one
 *  that is actually printed there, at their domain, built from their name. */
export function emailInResults(results: readonly SearchResult[], name: string, domain: string): PublishedEmail | null {
  for (const r of results) {
    const hit = emailFor(
      name,
      domain,
      emailsInHtml(`${r.title} ${r.description}`).map((email) => ({ email, url: r.url }))
    );
    if (hit && /^https?:\/\//i.test(r.url)) return hit;
  }
  return null;
}

export interface EmailGuess {
  email: string;
  /** Why this format. Shown beside it, so it never reads as a fact. */
  why: string;
}

/** The format this company builds its addresses in, learned from a
 *  colleague's published address: one that matches a named colleague, or one
 *  whose shape leaves no doubt (jane.doe@). Null when the site shows neither. */
export function learnedFormat(name: string, domain: string, published: readonly PublishedEmail[], staff: readonly Pick<Person, "name">[]): { format: string; from: string } | null {
  for (const e of published) {
    if (!sameDomain(e.email, domain)) continue;
    for (const s of staff) {
      const format = sameName(s.name, name) ? null : formatOf(e.email, s.name);
      if (format) return { format, from: e.email };
    }
  }
  for (const e of published) {
    const format = sameDomain(e.email, domain) && formatOf(e.email, name) === null ? shapeFormat(e.email) : null;
    if (format) return { format, from: e.email };
  }
  return null;
}

/** The likely address, for when none is published. A GUESS: it is shown as one
 *  and it is never exported. The format is copied from a colleague's published
 *  address when the site shows one; otherwise it is the most usual format. */
export function guessEmail(name: string, domain: string, published: readonly PublishedEmail[], staff: readonly Pick<Person, "name">[], people: readonly string[] = []): EmailGuess | null {
  const mine = localParts(name);
  if (!mine["first.last"]) return null;
  const learned = learnedFormat(name, domain, published, staff);
  if (learned && !someoneElses(`${mine[learned.format]}@${domain}`, name, people)) return { email: `${mine[learned.format]}@${domain}`, why: `same format as ${learned.from}` };
  return { email: `${mine["first.last"]}@${domain}`, why: "the most common format, not checked" };
}

// ---------------------------------------------------------------------------
// Where an address stands
// ---------------------------------------------------------------------------

/** The free email finders, in the order they are asked. None charges for a
 *  miss; `free` is how many found addresses its free plan gives in a month. */
export const FINDERS = [
  { id: "datagma", name: "Datagma", free: 100, env: "DATAGMA_API_KEY" },
  { id: "prospeo", name: "Prospeo", free: 100, env: "PROSPEO_API_KEY" },
  { id: "hunter", name: "Hunter", free: 50, env: "HUNTER_API_KEY" },
  { id: "getprospect", name: "GetProspect", free: 50, env: "GETPROSPECT_API_KEY" },
] as const;
export type FinderId = (typeof FINDERS)[number]["id"];
export const finderOf = (kind: string | null | undefined): (typeof FINDERS)[number] | undefined => FINDERS.find((f) => f.id === kind);

/** The free mailbox checker: `free` checks a day. */
export const CHECKER = { id: "qev", name: "QuickEmailVerification", free: 100, env: "QUICKEMAILVERIFICATION_API_KEY" } as const;

/** What a mailbox check said. "catchAll": their server accepts every address,
 *  real or not, so it proves nothing. */
export type Check = "valid" | "catchAll" | "invalid" | "unknown";

export interface EmailFacts {
  email: string | null;
  emailSource: string | null;
  emailKind: string | null;
  emailCheck: string | null;
  emailCheckBy: string | null;
  emailGuess: string | null;
  emailGuessWhy: string | null;
}

export interface Standing {
  /** The address to show, if there is one. */
  email: string | null;
  /** "theirs": published, or found for them by a finder. "guess": built from
   *  their name. */
  as: "theirs" | "guess" | "none";
  /** Where it came from and how sure it is. Shown beside it. */
  says: string;
  /** The page or record that shows it. */
  href: string | null;
  /** Goes out in the CSV: published, or found and the mailbox confirmed. */
  exported: boolean;
}

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** What a row may say about its address. A guess stays a guess whatever a
 *  check says about it, and it is never exported. */
export function emailStanding(r: EmailFacts): Standing {
  const finder = finderOf(r.emailKind);
  if (r.email && finder) {
    const how =
      r.emailCheck === "valid"
        ? `mailbox confirmed by ${r.emailCheckBy ?? finder.name}`
        : r.emailCheck === "catchAll"
          ? "can't be confirmed: their server accepts every address"
          : r.emailCheck === "unknown"
            ? "the mailbox check gave no answer"
            : "not checked yet";
    return { email: r.email, as: "theirs", says: `found by ${finder.name}, ${how}`, href: r.emailSource, exported: r.emailCheck === "valid" };
  }
  if (r.email && r.emailSource) {
    const says = r.emailKind === "site" ? "on their site" : r.emailKind === "fmcsa" ? "on their FMCSA filing" : `shown on ${hostOf(r.emailSource)}`;
    return { email: r.email, as: "theirs", says, href: r.emailSource, exported: true };
  }
  if (r.emailGuess) {
    const says =
      r.emailCheck === "valid"
        ? "guess, mailbox check passed"
        : r.emailCheck === "catchAll"
          ? "guess, can't be confirmed: their server accepts every address"
          : (r.emailGuessWhy ?? "not checked");
    return { email: r.emailGuess, as: "guess", says, href: null, exported: false };
  }
  return { email: null, as: "none", says: r.emailCheck === "invalid" ? "none found: the usual formats don't exist at their domain" : "", href: null, exported: false };
}

/** The same thing in two short lines, for the "i" beside the address: where it
 *  came from, and how sure it is. Null when there is no address. */
export function emailWords(r: EmailFacts): [string, string] | null {
  const at = emailStanding(r);
  if (at.as === "none" || !at.email) return null;
  const finder = at.as === "theirs" ? finderOf(r.emailKind) : undefined;
  const catchAll = "Can't be confirmed: their server accepts every address";
  if (at.as === "guess") {
    return ["Built from their name", r.emailCheck === "valid" ? "Not found anywhere, but the mailbox exists" : r.emailCheck === "catchAll" ? catchAll : "Not found anywhere"];
  }
  if (finder) {
    return [
      `Found by ${finder.name}`,
      r.emailCheck === "valid" ? "Mailbox confirmed" : r.emailCheck === "catchAll" ? catchAll : r.emailCheck === "unknown" ? "The mailbox check gave no answer" : "Mailbox not checked yet",
    ];
  }
  return [r.emailKind === "site" ? "On their own site" : r.emailKind === "fmcsa" ? "On their FMCSA filing" : `Shown on ${hostOf(r.emailSource ?? "")}`, r.emailKind === "site" || r.emailKind === "fmcsa" ? "Published by them" : "Published there"];
}

/** The addresses worth a mailbox check, likeliest first, three at most: the
 *  format a colleague's address shows, then the three that cover most owners
 *  at this size (first@, flast@, first.last@). */
export function guessOrder(name: string, domain: string, learned: string | null, people: readonly string[] = []): string[] {
  const mine = localParts(name);
  const out: string[] = [];
  for (const format of [learned, "first", "flast", "first.last"]) {
    const local = format ? mine[format] : undefined;
    const email = `${local}@${domain}`;
    if (local && !out.includes(email) && !someoneElses(email, name, people)) out.push(email);
  }
  return out.slice(0, 3);
}

/** True while a free service that is switched on could still add to this
 *  row's address: a finder not asked yet, or a mailbox check not run.
 *  `on` is the ids of the services that have a key. */
export function emailOpen(r: EmailFacts & { leaderName: string | null; domain: string | null; emailAsked: readonly string[] }, on: readonly string[]): boolean {
  if (!r.leaderName || !r.domain) return false;
  const checker = on.includes(CHECKER.id);
  if (r.email) return finderOf(r.emailKind) !== undefined && checker && r.emailCheckBy !== CHECKER.name;
  if (FINDERS.some((f) => on.includes(f.id) && !r.emailAsked.includes(f.id))) return true;
  return checker && !r.emailAsked.includes(CHECKER.id);
}

// ---------------------------------------------------------------------------
// What the site says, all together
// ---------------------------------------------------------------------------

export interface SiteFacts {
  /** The pages that loaded. */
  pages: string[];
  /** True when one of them names the company. */
  named: boolean;
  laneShown: boolean;
  leader: Person | null;
  staff: Person[];
  stack: StackSignal[];
}

export function siteFacts(pages: readonly SitePage[], c: Pick<CompanyHit, "name">, lane: Lane): SiteFacts {
  const ok = pages.filter((p) => p.html || p.text);
  const words = ok.map((p) => `${p.text}\n${linesOf(p.html).join("\n")}`).join("\n");
  // The home page is where customers get quoted, so a bare name and title there
  // never says who runs the company.
  const inner = ok.slice(1).flatMap(peopleOn);
  const staff = inner.concat(ok.slice(0, 1).flatMap(peopleOn));
  // What the site says in a sentence ("our CEO, Jo Example"), and in its page data.
  const said = ok.flatMap((p) => linesOf(p.html).flatMap((line) => saidLeaders(line, c.name, p.url, true)).concat(introduced(p, c.name)));
  const data = ok.flatMap((p) => jsonLdPeople(p.html, c.name, p.url));
  return {
    pages: ok.map((p) => p.url),
    named: pageNames(words, c.name),
    laneShown: lane.match.test(words),
    leader: leaderAmong(inner, c.name) ?? leaderAmong(said, c.name) ?? leaderAmong(data, c.name),
    staff,
    stack: stackOn(ok),
  };
}

/** One true line, built only from what the row holds. */
export function hookFor(c: { band: string; city: string | null; state: string | null; founded: number | null; stack: readonly StackSignal[] }): string {
  const where = [c.city, c.state].filter(Boolean).join(", ");
  const start = c.founded ? `Founded ${c.founded}${where ? ` in ${where}` : ""}` : where ? `Based in ${where}` : "";
  const tools = c.stack.slice(0, 3).map((s) => s.name);
  const shows = tools.length ? `Their site shows ${tools.length > 1 ? `${tools.slice(0, -1).join(", ")} and ${tools[tools.length - 1]}` : tools[0]}.` : "";
  return [start && `${start}.`, `${c.band} people.`, shows].filter(Boolean).join(" ");
}

/** The LinkedIn people search for the row. A link to click, never a page to
 *  fetch. Built the way lead-csv's linkedinSearchUrl is. */
export { linkedinSearchUrl } from "@/lib/lead-csv";

/** Where to look for the owner when none was found: everyone who works there,
 *  on the company's own LinkedIn page, or a people search for the usual titles
 *  when its page isn't known. A link to click, never a page to fetch. */
export function findOwnerUrl(c: { name: string; linkedinUrl: string | null }): string {
  const page = linkedinCompanyUrl(c.linkedinUrl ?? "");
  return page ? `${page}/people/` : linkedinSearchUrl(c.name, "(Owner OR CEO OR Founder OR President)");
}

// ---------------------------------------------------------------------------
// CSV, for the email tool
// ---------------------------------------------------------------------------

export interface CsvRow extends EmailFacts {
  leaderName: string | null;
  leaderTitle: string | null;
  name: string;
  website: string | null;
  city: string | null;
  state: string | null;
  lane: string;
  hook: string | null;
  status: string;
}

export const CSV_HEADERS = ["Email", "First Name", "Last Name", "Title", "Company", "Website", "City", "State", "Lane", "Hook", "Email Source", "Status"] as const;

/** Only rows whose address is published, or was found by a finder and its
 *  mailbox confirmed. A guess has no way in, checked or not. */
export function csvRows(rows: readonly CsvRow[]): string[][] {
  return rows
    .filter((r) => emailStanding(r).exported)
    .map((r) => {
      const words = (r.leaderName ?? "").split(/\s+/).filter(Boolean);
      return [
        r.email as string,
        words[0] ?? "",
        words.length > 1 ? words[words.length - 1] : "",
        r.leaderTitle ?? "",
        r.name,
        r.website ?? "",
        r.city ?? "",
        r.state ?? "",
        laneOf(r.lane)?.label ?? r.lane,
        r.hook ?? "",
        r.emailSource ?? emailStanding(r).says,
        STATUSES.find((s) => s.id === r.status)?.label ?? r.status,
      ];
    });
}
