// The Lead generator — Outscraper's Google Maps search plus the enrichments
// each channel needs, turned into three CSVs (lead-csv.ts):
//
//   calls     Eastern-time roofers to dial: phone type, owner, a deliverable email
//   linkedin  roofers whose owner we can name
//   email     roofers with a deliverable address AND the page it is published on
//
// Roofing contractors, US + Canada, Quebec excluded everywhere.
//
// EVERYTHING HERE IS PURE except stepRun, which drives an injected LeadIO: the
// route hands it Prisma + outscraper.ts + the free website fetch (lead-io.ts),
// scripts/verify-lead-generator.ts hands it an in-memory store and fixtures. So
// the whole loop — what is searched, what is enriched, what qualifies, what is
// exported, what is never exported twice — is proven offline.
//
// THE LOOP (one bounded step per POST; routes never wait on Outscraper):
//   1. read every pending Outscraper task once; a finished one is STORED at once
//      (results live on Outscraper for 2 hours) — places into LeadPlace, each
//      enrichment onto its place with its own timestamp
//   2. walk the channel's candidates from the cache, best first (most reviews,
//      rating, place id), skipping anything in the channel's ledger (calls: and
//      anything already a Business or SdrProspect)
//   3. enrich ONLY what the channel needs, only for those candidates, batched
//   4. short of N, search more Maps pages: unsearched localities biggest first,
//      then deeper pages where the last one came back full
//   5. exactly N qualify → finish: ledger + run rows + CSV in one transaction
//      (lead-io.ts). Extras stay in the cache for the next run, never re-billed.
// Every paid unit is bounded by the caps fixed at start from the estimate's
// maximum, which is what the balance was checked against.

import { z } from "zod";
import { REGIONS, METRO_TIMEZONES, metrosInRegions } from "@/lib/call-timing";
import { compareProspects, isCallableProspect } from "@/lib/crm";
import { normalizePhone } from "@/lib/call-queue-csv";
import {
  buildCallsCsv,
  buildEmailCsv,
  buildLinkedinCsv,
  callsFileName,
  cleanCompanyName,
  cleanWebsite,
  emailFileName,
  firstNameOf,
  linkedinFileName,
  linkedinSearchUrl,
  type CallsRow,
  type EmailRow,
  type LinkedinRow,
} from "@/lib/lead-csv";

// ---------------------------------------------------------------------------
// Channels and the numbers the estimate multiplies out
// ---------------------------------------------------------------------------

export const LEAD_CHANNELS = ["calls", "linkedin", "email"] as const;
export type LeadChannel = (typeof LEAD_CHANNELS)[number];
export const MAX_LEAD_TARGET = 2000;

export const leadRequestSchema = z.object({
  channel: z.enum(LEAD_CHANNELS),
  target: z.number().int().min(1).max(MAX_LEAD_TARGET),
});

export const SEARCH_TERM = "Roofing contractor";
/** Places per Maps query page. skipPlaces moves in steps of this. */
export const PAGE_SIZE = 20;
/** Maps serves at most 400 places per query, so the deepest page skips 380. */
export const MAX_SKIP = 400;
/** Queries per Outscraper request. The API takes up to 250; 100 keeps a GET
 *  URL of e-mail addresses well under the 8 KB servers accept. */
export const OUTSCRAPER_BATCH = 100;

/** USD per 1,000, paid rate (free allowances ignored — the estimate is
 *  conservative on purpose). */
export const PRICE_USD_PER_1000 = { records: 3, phones: 5, contacts: 3, validate: 3 } as const;

/** Candidates per Maps record: OPERATIONAL, 5+ reviews, in zone, new. Kevin's
 *  ~0.8 for calls, which qualify on exactly these filters. */
export const BASE_YIELD = 0.8;
/** Qualified leads per enriched candidate. Calls qualify on the base filters
 *  alone; email 0.4 per Kevin; LinkedIn 0.12, measured on the first live runs
 *  (4 owners in 34 roofers — Outscraper contacts, plus the regex-only scan). */
export const QUALIFY_YIELD: Record<LeadChannel, number> = { calls: 1, email: 0.4, linkedin: 0.12 };
/** The caps (and so the quoted maximum) are this multiple of the expectation. */
export const MAX_FACTOR = 2;
/** Validations per place at most: the best email, then up to two fallbacks. */
export const MAX_EMAIL_TRIES = 3;
/** Maps pages one step may submit. */
export const MAX_PAGES_PER_STEP = 40;
/** Free website scans one step runs inline, and how many at once. */
export const SITE_SCANS_PER_STEP = 12;
export const SITE_SCAN_CONCURRENCY = 6;
/** A task still Pending after this is reported failed (results expire at 2h). */
export const TASK_TIMEOUT_MS = 30 * 60_000;
/** Cache rows read per page of the candidate walk. */
export const CACHE_PAGE = 500;
/** The one email-validator status that means deliverable ("SMTP validated"). */
export const DELIVERABLE = "RECEIVING";

// ---------------------------------------------------------------------------
// Targeting — where each channel searches, and which records it keeps
// ---------------------------------------------------------------------------

/** IANA zones on Eastern time. A calls record's OWN time_zone must be one of
 *  these: Halifax (Atlantic), St John's (Newfoundland) and anything Central are
 *  out even when found under an Eastern search. */
export const EASTERN_ZONES: ReadonlySet<string> = new Set([
  "America/New_York",
  "America/Detroit",
  "America/Toronto",
  "America/Montreal",
  "America/Nipigon",
  "America/Thunder_Bay",
  "America/Iqaluit",
  "America/Indiana/Indianapolis",
  "America/Indiana/Marengo",
  "America/Indiana/Petersburg",
  "America/Indiana/Vevay",
  "America/Indiana/Vincennes",
  "America/Indiana/Winamac",
  "America/Kentucky/Louisville",
  "America/Kentucky/Monticello",
  "America/Fort_Wayne",
  "America/Indianapolis",
  "America/Louisville",
  "US/Eastern",
  "US/Michigan",
  "Canada/Eastern",
  "EST5EDT",
]);

const CA_CODES = new Set(["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"]);
const stOf = (locality: string): string => locality.split(",").pop()?.trim().toUpperCase() ?? "";
const isQuebecLocality = (locality: string): boolean => stOf(locality) === "QC";

/** Calls: the east rotation minus Quebec minus any locality not on Eastern
 *  time (NS/NB/PE on Halifax, NL on St John's). Biggest markets first. */
export const CALL_LOCALITIES: readonly string[] = metrosInRegions(["east"]).filter(
  (l) => !isQuebecLocality(l) && EASTERN_ZONES.has(METRO_TIMEZONES[l] ?? "")
);
/** Email + LinkedIn: the whole rotation minus Quebec, any time zone. */
export const ALL_LOCALITIES: readonly string[] = metrosInRegions([...REGIONS]).filter((l) => !isQuebecLocality(l));
const CALL_SET = new Set(CALL_LOCALITIES);
const ALL_SET = new Set(ALL_LOCALITIES);

export function localitiesFor(channel: LeadChannel): readonly string[] {
  return channel === "calls" ? CALL_LOCALITIES : ALL_LOCALITIES;
}

export function regionOfLocality(locality: string): "CA" | "US" {
  return CA_CODES.has(stOf(locality)) ? "CA" : "US";
}

/** "Roofing contractor, Toronto, ON, Canada". */
export function searchQuery(locality: string): string {
  return `${SEARCH_TERM}, ${locality}, ${regionOfLocality(locality) === "CA" ? "Canada" : "USA"}`;
}

// ---------------------------------------------------------------------------
// One Maps record → one cache row
// ---------------------------------------------------------------------------

export interface PlaceRow {
  googlePlaceId: string;
  /** The rotation locality it was searched under. */
  locality: string;
  name: string;
  address: string | null;
  city: string | null;
  /** Two-letter code: "ON", "NY". */
  state: string | null;
  countryCode: string | null;
  phone: string | null;
  website: string | null;
  /** Website host without www — what Emails & Contacts is queried with. Null
   *  for a shared host (a Facebook page is not the business's domain). */
  domain: string | null;
  rating: number | null;
  reviewCount: number | null;
  businessStatus: string | null;
  timeZone: string | null;
  category: string | null;
  mapsUrl: string | null;
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export const STATE_CODE_BY_NAME: Record<string, string> = Object.fromEntries(
  (
    "alabama AL|alaska AK|arizona AZ|arkansas AR|california CA|colorado CO|connecticut CT|delaware DE|" +
    "district of columbia DC|florida FL|georgia GA|hawaii HI|idaho ID|illinois IL|indiana IN|iowa IA|kansas KS|" +
    "kentucky KY|louisiana LA|maine ME|maryland MD|massachusetts MA|michigan MI|minnesota MN|mississippi MS|" +
    "missouri MO|montana MT|nebraska NE|nevada NV|new hampshire NH|new jersey NJ|new mexico NM|new york NY|" +
    "north carolina NC|north dakota ND|ohio OH|oklahoma OK|oregon OR|pennsylvania PA|rhode island RI|" +
    "south carolina SC|south dakota SD|tennessee TN|texas TX|utah UT|vermont VT|virginia VA|washington WA|" +
    "west virginia WV|wisconsin WI|wyoming WY|alberta AB|british columbia BC|manitoba MB|new brunswick NB|" +
    "newfoundland and labrador NL|northwest territories NT|nova scotia NS|nunavut NU|ontario ON|" +
    "prince edward island PE|quebec QC|québec QC|saskatchewan SK|yukon YT"
  )
    .split("|")
    .map((pair) => [pair.slice(0, -3), pair.slice(-2)])
);
const STATE_CODES = new Set(Object.values(STATE_CODE_BY_NAME));

/** "ON" from state_code, or from state ("Ontario") — Canadian records carry
 *  state_code null. Null when neither names a US state or province. */
export function stateCodeOf(r: { state?: unknown; state_code?: unknown }): string | null {
  const code = str(r.state_code)?.toUpperCase();
  if (code && STATE_CODES.has(code)) return code;
  return STATE_CODE_BY_NAME[str(r.state)?.toLowerCase() ?? ""] ?? null;
}

// Hosts that are somebody else's platform, not the business's own domain.
const SHARED_HOSTS = [
  "facebook.com", "fb.com", "instagram.com", "linkedin.com", "twitter.com", "x.com", "youtube.com", "tiktok.com",
  "google.com", "g.page", "goo.gl", "business.site", "sites.google.com", "blogspot.com", "wordpress.com",
  "wixsite.com", "weebly.com", "square.site", "godaddysites.com", "carrd.co", "linktr.ee",
  "yelp.com", "yelp.ca", "bbb.org", "houzz.com", "homestars.com", "angi.com", "angieslist.com",
  "homeadvisor.com", "thumbtack.com", "porch.com", "nextdoor.com", "yellowpages.com", "yellowpages.ca",
];

/** True for an http(s) URL on a public-looking host — never an IP literal,
 *  localhost or a bare name. The free website fetch only ever goes here. */
export function isPublicHttpUrl(u: string | null | undefined): boolean {
  if (!u) return false;
  try {
    const url = new URL(u);
    const h = url.hostname.toLowerCase();
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return false;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(":") || h.startsWith("[")) return false;
    return h.includes(".");
  } catch {
    return false;
  }
}

export function domainOf(website: string | null | undefined): string | null {
  if (!isPublicHttpUrl(website)) return null;
  const host = new URL(website as string).hostname.toLowerCase().replace(/^www\./, "");
  if (SHARED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return null;
  return host;
}

/** An Outscraper Maps record → the cache row, or null without a place id or
 *  a name (such a record cannot be deduplicated or exported). */
export function mapRecord(r: unknown, locality: string): PlaceRow | null {
  if (!isObj(r)) return null;
  const googlePlaceId = str(r.place_id);
  const name = str(r.name);
  if (!googlePlaceId || !name) return null;
  const website = cleanWebsite(str(r.website) ?? str(r.site)) || null;
  return {
    googlePlaceId,
    locality,
    name,
    address: str(r.address) ?? str(r.full_address),
    city: str(r.city),
    state: stateCodeOf(r),
    countryCode: str(r.country_code)?.toUpperCase() ?? null,
    phone: str(r.phone),
    website,
    domain: domainOf(website),
    rating: num(r.rating),
    reviewCount: num(r.reviews) === null ? null : Math.round(num(r.reviews) as number),
    businessStatus: str(r.business_status),
    timeZone: str(r.time_zone),
    category: str(r.category) ?? str(r.type),
    mapsUrl: str(r.location_link),
  };
}

// ---------------------------------------------------------------------------
// A cached place and its enrichments
// ---------------------------------------------------------------------------

export const PHONE_TYPES = ["mobile", "landline", "voip", "unknown"] as const;
export type PhoneType = (typeof PHONE_TYPES)[number];

/** carrier_type → PhoneType. null (Outscraper withheld it: "See available
 *  results") and anything unrecognised are "unknown". */
export function toPhoneType(raw: unknown): PhoneType {
  const t = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return (PHONE_TYPES as readonly string[]).includes(t) ? (t as PhoneType) : "unknown";
}

export interface StoredEmail {
  email: string;
  /** As Outscraper gave it: a page URL, or a label ("yahoo", "fb", "smtp"…);
   *  for an address the website scan found, the page it was on. */
  source: string | null;
  /** Came from an Outscraper contact with an owner title. */
  fromOwner: boolean;
  /** The page it is published on, once resolved (resolveSourceUrl). */
  sourceUrl: string | null;
  /** email-validator status; null = not validated yet. */
  status: string | null;
  validatedAt: number | null;
}

export interface SiteScan {
  emails: { email: string; url: string }[];
  owner: string | null;
  /** The role the site states beside the owner's name ("Founder"), if any.
   *  Absent on scans stored before it was read. */
  ownerTitle?: string | null;
  pages: string[];
}

export type OwnerSource = "outscraper" | "website";

export interface CachedPlace extends PlaceRow {
  facebookUrl: string | null;
  phoneType: PhoneType | null;
  phoneTypeAt: number | null;
  /** The raw Emails & Contacts record for the domain, stored before use. */
  contacts: unknown;
  contactsAt: number | null;
  emails: StoredEmail[];
  ownerName: string | null;
  ownerTitle: string | null;
  linkedinUrl: string | null;
  ownerSource: OwnerSource | null;
  siteScan: SiteScan | null;
  siteScanAt: number | null;
}

export type PlacePatch = { googlePlaceId: string } & Partial<
  Pick<
    CachedPlace,
    | "facebookUrl"
    | "phoneType"
    | "phoneTypeAt"
    | "contacts"
    | "contactsAt"
    | "emails"
    | "ownerName"
    | "ownerTitle"
    | "linkedinUrl"
    | "ownerSource"
    | "siteScan"
    | "siteScanAt"
  >
>;

export function newCachedPlace(row: PlaceRow): CachedPlace {
  return {
    ...row,
    facebookUrl: null,
    phoneType: null,
    phoneTypeAt: null,
    contacts: null,
    contactsAt: null,
    emails: [],
    ownerName: null,
    ownerTitle: null,
    linkedinUrl: null,
    ownerSource: null,
    siteScan: null,
    siteScanAt: null,
  };
}

/** Stored JSON → emails, dropping anything malformed. */
export function parseStoredEmails(raw: unknown): StoredEmail[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isObj).flatMap((e) => {
    const email = str(e.email)?.toLowerCase();
    if (!email) return [];
    return [{
      email,
      source: str(e.source),
      fromOwner: e.fromOwner === true,
      sourceUrl: str(e.sourceUrl),
      status: str(e.status),
      validatedAt: num(e.validatedAt),
    }];
  });
}

export function parseSiteScan(raw: unknown): SiteScan | null {
  if (!isObj(raw)) return null;
  const emails = (Array.isArray(raw.emails) ? raw.emails : []).filter(isObj).flatMap((e) => {
    const email = str(e.email)?.toLowerCase();
    const url = str(e.url);
    return email && url ? [{ email, url }] : [];
  });
  const pages = (Array.isArray(raw.pages) ? raw.pages : []).filter((p): p is string => typeof p === "string");
  // A scan stored before isLikelyPersonName existed may hold a junk owner.
  const owner = isLikelyPersonName(str(raw.owner)) ? str(raw.owner) : null;
  return { emails, owner, ownerTitle: owner ? str(raw.ownerTitle) : null, pages };
}

// --- people ------------------------------------------------------------------

export interface ContactPerson {
  name: string | null;
  title: string | null;
  linkedin: string | null;
  emails: { email: string; source: string | null }[];
}

/** "john smith" → "John Smith". Names already mixed-case are left alone. */
export function properName(s: string): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (t !== t.toLowerCase() && t !== t.toUpperCase()) return t;
  return t.toLowerCase().replace(/(^|[\s'’-])([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase());
}

function properTitle(s: string): string {
  return properName(s).replace(/\b(Ceo|Coo|Cfo|Cto)\b/g, (w) => w.toUpperCase());
}

function emailList(raw: unknown): { email: string; source: string | null }[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((e) => {
    const value = typeof e === "string" ? e : isObj(e) ? str(e.value) ?? str(e.email) : null;
    const email = value?.trim().toLowerCase();
    if (!email || !plausibleEmail(email)) return [];
    return [{ email, source: isObj(e) ? str(e.source) : null }];
  });
}

/** Contacts out of an Emails & Contacts record, read defensively: contacts
 *  was EMPTY for 10 of 10 Toronto roofers probed, and the person fields vary
 *  (full_name / name / first_name + last_name; title / position / job_title;
 *  linkedin / socials.linkedin / linkedin_url). */
export function contactPeople(raw: unknown): ContactPerson[] {
  const list = isObj(raw) && Array.isArray(raw.contacts) ? raw.contacts : [];
  return list.filter(isObj).map((c) => {
    const parts = [str(c.first_name), str(c.last_name)].filter(Boolean).join(" ");
    const socials = isObj(c.socials) ? c.socials : {};
    return {
      name: str(c.full_name) ?? str(c.name) ?? (parts || null),
      title: str(c.title) ?? str(c.position) ?? str(c.job_title),
      linkedin: str(c.linkedin) ?? str(socials.linkedin) ?? str(c.linkedin_url),
      emails: emailList(c.emails),
    };
  });
}

/** Owner, founder, president or CEO — whole words, any case ("Co-Owner"
 *  counts; "Vice President" and "Assistant to the CEO" do not; manager and
 *  estimator never do). */
export function isOwnerTitle(title: string | null | undefined): boolean {
  const t = (title ?? "").toLowerCase();
  const words = t.split(/[^a-z]+/).filter(Boolean);
  if (words.includes("vice") || words.includes("assistant")) return false;
  if (/\bchief executive\b/.test(t)) return true;
  return words.some((w) => w === "owner" || w === "founder" || w === "president" || w === "ceo" || w === "cofounder" || w === "coowner");
}

/** The first named contact with an owner title, or null. */
export function ownerPerson(people: readonly ContactPerson[]): ContactPerson | null {
  return people.find((p) => p.name && isOwnerTitle(p.title)) ?? null;
}

/** A person's LinkedIn profile: a /in/ URL as given, or a bare handle
 *  ("simokhodsky") made into one. A company page is not a profile. */
export function linkedinProfileUrl(v: string | null | undefined): string | null {
  const s = (v ?? "").trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      return /(^|\.)linkedin\.com$/i.test(u.hostname) && /^\/in\/[^/]+/.test(u.pathname) ? u.toString() : null;
    } catch {
      return null;
    }
  }
  return /^[A-Za-z0-9_%-]{3,100}$/.test(s) ? `https://www.linkedin.com/in/${s}` : null;
}

// --- emails ------------------------------------------------------------------

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const NOT_A_MAILBOX = /\.(png|jpe?g|gif|webp|svg|css|js|ico)$/i;
const PLACEHOLDER_DOMAINS = new Set(["example.com", "domain.com", "email.com", "yourdomain.com", "sentry.io", "wixpress.com", "sentry-next.wixpress.com"]);

export function plausibleEmail(e: string): boolean {
  const m = /^[a-z0-9._%+-]+@([a-z0-9.-]+\.[a-z]{2,})$/i.exec(e);
  return !!m && !NOT_A_MAILBOX.test(e) && !PLACEHOLDER_DOMAINS.has(m[1].toLowerCase());
}

export function isHttpUrl(s: string | null | undefined): boolean {
  return !!s && /^https?:\/\/[^\s/]+\.[^\s]+/i.test(s);
}

/** Every address on a page (mailto: and plain text, &#64; decoded),
 *  lowercased, de-duplicated, placeholders dropped. */
export function emailsInHtml(html: string): string[] {
  const decoded = html.replace(/&#0*64;|&#x0*40;/gi, "@").replace(/%40/g, "@");
  const out = new Set<string>();
  for (const m of Array.from(decoded.matchAll(EMAIL_RE))) {
    const e = m[0].toLowerCase().replace(/^[._%+-]+/, "");
    if (plausibleEmail(e)) out.add(e);
  }
  return Array.from(out);
}

/** Found addresses folded into the stored list: an address already stored
 *  keeps its validation; a URL source beats a label; owner-ness accumulates. */
export function mergeEmails(
  existing: readonly StoredEmail[],
  found: readonly { email: string; source: string | null; fromOwner?: boolean }[]
): StoredEmail[] {
  const out = existing.map((e) => ({ ...e }));
  for (const f of found) {
    const email = f.email.toLowerCase();
    const have = out.find((e) => e.email === email);
    if (!have) {
      out.push({ email, source: f.source, fromOwner: !!f.fromOwner, sourceUrl: null, status: null, validatedAt: null });
      continue;
    }
    if (!isHttpUrl(have.source) && isHttpUrl(f.source)) have.source = f.source;
    else if (!have.source && f.source) have.source = f.source;
    have.fromOwner = have.fromOwner || !!f.fromOwner;
  }
  return out;
}

/** Every address an Emails & Contacts record carries: the company's, then
 *  each contact's (marked fromOwner when that contact has an owner title). */
export function emailsFromContacts(raw: unknown): { email: string; source: string | null; fromOwner: boolean }[] {
  const company = isObj(raw) ? emailList(raw.emails).map((e) => ({ ...e, fromOwner: false })) : [];
  const people = contactPeople(raw).flatMap((p) => p.emails.map((e) => ({ ...e, fromOwner: isOwnerTitle(p.title) && !!p.name })));
  return [...company, ...people];
}

const emailDomain = (e: string): string => e.slice(e.lastIndexOf("@") + 1);

/**
 * The order addresses are tried in:
 *   0 the owner's own — from an owner contact, or a local part that starts
 *     with the known owner's first name (john@, john.smith@)
 *   1 an address at the business's own website domain (info@, office@)
 *   2 anything else found
 * Stable within a tier: the order Outscraper (then the website) gave them.
 */
export function emailCandidates(p: Pick<CachedPlace, "emails" | "ownerName" | "domain">): StoredEmail[] {
  const first = firstNameOf(p.ownerName).toLowerCase().replace(/[^a-z]/g, "");
  const tier = (e: StoredEmail): number => {
    const local = e.email.slice(0, e.email.indexOf("@"));
    if (e.fromOwner || (first.length >= 3 && local.startsWith(first))) return 0;
    const d = emailDomain(e.email);
    if (p.domain && (d === p.domain || d.endsWith(`.${p.domain}`))) return 1;
    return 2;
  };
  return p.emails
    .filter((e) => plausibleEmail(e.email))
    .map((e, i) => ({ e, t: tier(e), i }))
    .sort((a, b) => a.t - b.t || a.i - b.i)
    .map((x) => x.e);
}

export type SourceResolution = { url: string } | { scan: true } | { none: true };

/** Not scanned yet, and the business has its OWN site to scan (a Facebook
 *  page or a directory listing is not one: domainOf is null for those). */
export function needsSiteScan(p: Pick<CachedPlace, "website" | "domain" | "siteScanAt">): boolean {
  return p.siteScanAt === null && !!p.domain && isPublicHttpUrl(p.website);
}

/**
 * The page an address is published on — every emailed row must carry one:
 *   1 its source, when Outscraper gave a page URL
 *   2 else the business's own website pages (home + contact/about/team), free,
 *     scanned once per place for that exact address → { scan } until done
 *   3 else the Facebook page, when the source is "fb"
 *   4 else none: the address is NOT used (counted as noSourcePage)
 */
export function resolveSourceUrl(
  e: Pick<StoredEmail, "email" | "source">,
  p: Pick<CachedPlace, "website" | "domain" | "siteScan" | "siteScanAt" | "facebookUrl">
): SourceResolution {
  if (e.source && isHttpUrl(e.source)) return { url: e.source };
  if (needsSiteScan(p)) return { scan: true };
  const hit = p.siteScan?.emails.find((x) => x.email === e.email.toLowerCase());
  if (hit) return { url: hit.url };
  if (e.source?.toLowerCase() === "fb" && p.facebookUrl && isHttpUrl(p.facebookUrl)) return { url: p.facebookUrl };
  return { none: true };
}

// --- deriving and applying ---------------------------------------------------

/** The owner, from an Outscraper contact with an owner title first, else the
 *  free website scan (with the role the site states beside the name). */
export function deriveOwner(
  p: Pick<CachedPlace, "contacts" | "siteScan">
): Pick<CachedPlace, "ownerName" | "ownerTitle" | "linkedinUrl" | "ownerSource"> {
  const person = ownerPerson(contactPeople(p.contacts));
  if (person?.name) {
    return {
      ownerName: properName(person.name),
      ownerTitle: person.title ? properTitle(person.title) : null,
      linkedinUrl: linkedinProfileUrl(person.linkedin),
      ownerSource: "outscraper",
    };
  }
  if (p.siteScan?.owner) {
    return { ownerName: p.siteScan.owner, ownerTitle: p.siteScan.ownerTitle ?? null, linkedinUrl: null, ownerSource: "website" };
  }
  return { ownerName: null, ownerTitle: null, linkedinUrl: null, ownerSource: null };
}

/** Recompute everything derived (owner, each email's page) and return the
 *  enrichment fields as a patch. */
function patchOf(next: CachedPlace): PlacePatch {
  const owner = deriveOwner(next);
  const emails = next.emails.map((e) => {
    const r = resolveSourceUrl(e, next);
    return { ...e, sourceUrl: "url" in r ? r.url : null };
  });
  return {
    googlePlaceId: next.googlePlaceId,
    facebookUrl: next.facebookUrl,
    phoneType: next.phoneType,
    phoneTypeAt: next.phoneTypeAt,
    contacts: next.contacts,
    contactsAt: next.contactsAt,
    emails,
    siteScan: next.siteScan,
    siteScanAt: next.siteScanAt,
    ...owner,
  };
}

export function applyPatch(p: CachedPlace, patch: PlacePatch): CachedPlace {
  return { ...p, ...patch };
}

/** An Emails & Contacts record arrived (or none did: stored as {} so the
 *  domain is never paid for again). */
export function applyContacts(p: CachedPlace, raw: unknown, now: number): PlacePatch {
  const rec = isObj(raw) ? raw : {};
  const socials = isObj(rec.socials) ? rec.socials : {};
  const fb = str(socials.facebook);
  return patchOf({
    ...p,
    contacts: rec,
    contactsAt: now,
    facebookUrl: isHttpUrl(fb) ? fb : p.facebookUrl,
    emails: mergeEmails(p.emails, emailsFromContacts(rec)),
  });
}

export function applyPhoneType(p: CachedPlace, type: PhoneType, now: number): PlacePatch {
  return patchOf({ ...p, phoneType: type, phoneTypeAt: now });
}

export function applyValidation(p: CachedPlace, email: string, status: string, now: number): PlacePatch {
  const e = email.toLowerCase();
  return patchOf({
    ...p,
    emails: p.emails.map((x) => (x.email === e ? { ...x, status: status.toUpperCase(), validatedAt: now } : x)),
  });
}

/** A website scan: its addresses join the list (each with its page as the
 *  source), its owner is used when Outscraper named none. */
export function applySiteScan(p: CachedPlace, scan: SiteScan, now: number): PlacePatch {
  return patchOf({
    ...p,
    siteScan: scan,
    siteScanAt: now,
    emails: mergeEmails(p.emails, scan.emails.map((x) => ({ email: x.email, source: x.url }))),
  });
}

// --- the free website scan (pure halves; the fetch lives in lead-io.ts) -------

const PAGE_PRIORITY: [RegExp, number][] = [
  [/contact/i, 0],
  [/about|who-we-are|our-story/i, 1],
  [/team|meet|staff|leadership|owner|founder/i, 2],
];

/** Up to three same-site pages worth reading, contact first, from the home
 *  page's links — or /contact and /about when it links none. */
export function sitePageLinks(html: string, base: string): string[] {
  if (!isPublicHttpUrl(base)) return [];
  const origin = new URL(base);
  const host = origin.hostname.replace(/^www\./, "");
  const found: { url: string; rank: number }[] = [];
  for (const m of Array.from(html.matchAll(/href\s*=\s*["']([^"'#]+)["']/gi))) {
    let u: URL;
    try {
      u = new URL(m[1], origin);
    } catch {
      continue;
    }
    if (u.hostname.replace(/^www\./, "") !== host || !/^https?:$/.test(u.protocol)) continue;
    if (/\.(pdf|jpe?g|png|gif|webp|svg|zip|docx?)$/i.test(u.pathname)) continue;
    const rank = PAGE_PRIORITY.find(([re]) => re.test(u.pathname))?.[1];
    if (rank === undefined) continue;
    u.search = "";
    u.hash = "";
    const url = u.toString();
    if (url === origin.toString() || found.some((f) => f.url === url)) continue;
    found.push({ url, rank });
  }
  const picked = found.sort((a, b) => a.rank - b.rank).slice(0, 3).map((f) => f.url);
  if (picked.length) return picked;
  return [new URL("/contact", origin).toString(), new URL("/about", origin).toString()];
}

// The role words owner-name.ts's regex tier anchors an owner on.
const SITE_ROLES = "(?:co-?)?(?:owner|founder)|proprietor|principal";
/** "Dana Price Co-Founder": the extractor reads the "Co" of Co-Founder or
 *  Co-Owner as a surname. Nobody's last name is "Co", so it is dropped. */
const CO_ROLE_TAIL = /\s+Co$/;

/** Words that are never part of a person's name. The website regex reads any
 *  capitalised run near "owner" as a name, and the live runs exported "Learn
 *  More Do" and "The Person Behind" that way. A wrong name is worse than none,
 *  so a website-found name with any of these words is no name at all. */
const NOT_NAME_WORDS = new Set(
  (
    "a an the and or of to in on at by for from with as is are was be been has have had do does did not no " +
    "our your my his her their its we you they us me it this that these those here there now today just only " +
    "more most less learn read view see click call contact email phone address home page menu close open " +
    "about team meet staff crew person people behind story mission values why choose who what where when how " +
    "owner founder president ceo manager director principal proprietor partner member employee " +
    "roof roofs roofing roofer roofers construction company contractor contractors services service repair " +
    "repairs replacement installation residential commercial emergency storm damage insurance claim claims " +
    "free quote estimate request schedule book get started best top quality new local family owned operated " +
    "since years every all professional certified licensed insured bonded award winning gallery reviews " +
    "testimonials blog news faq privacy policy terms hours location locations area areas serving served " +
    "inc llc ltd corp co group solutions exteriors siding gutters windows"
  ).split(" ")
);

/** True when every word of `name` could be part of a person's name: two to
 *  four capitalised words, none of them a NOT_NAME_WORDS word. */
export function isLikelyPersonName(name: string | null | undefined): boolean {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 4) return false;
  return words.every((w) => /^[A-Z][A-Za-z.'’-]*$/.test(w) && !NOT_NAME_WORDS.has(w.toLowerCase().replace(/[.'’]/g, "")));
}
const reEscape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The role a page states beside a name it named as the owner — the same
 *  phrasings the regex extractor anchors on: "Founded by Jane Doe" → Founder,
 *  "Owned & operated by …" → Owner, "Jane Doe, Founder", "Principal: Jane
 *  Doe", "Meet the founder, Jane Doe". Null when none is stated. */
export function siteRole(text: string, name: string): string | null {
  const n = name.trim().split(/\s+/).map(reEscape).join("\\s+");
  if (!n) return null;
  if (new RegExp(`\\bfounded\\s+by\\s+${n}`, "i").test(text)) return "Founder";
  if (new RegExp(`\\bowned(?:\\s*(?:&|and)?\\s*operated)?\\s+by\\s+${n}`, "i").test(text)) return "Owner";
  const m =
    new RegExp(`${n}\\s*(?:,|—|–|-|\\||\\n)\\s*(?:the\\s+)?(${SITE_ROLES})\\b`, "i").exec(text) ??
    new RegExp(`${n}\\s+(co-?(?:owner|founder))\\b`, "i").exec(text) ??
    new RegExp(`\\b(${SITE_ROLES})s?\\s*(?:[:—–-]|\\bis\\b)\\s*${n}`, "i").exec(text) ??
    new RegExp(`\\bmeet\\s+the\\s+(owner|founder)[,:]?\\s+${n}`, "i").exec(text);
  return m ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : null;
}

/** Fetched pages → the scan: each address with the first page it appears on,
 *  and the owner from the regex extractor (owner-name.ts's FREE tier only —
 *  injected, so this file never touches the AI or Firecrawl tiers), with the
 *  role that page states for them. */
export function siteScanFromPages(
  pages: readonly { url: string; html: string; text: string }[],
  businessName: string,
  extractOwners: (text: string, businessName: string) => string[]
): SiteScan {
  const emails: { email: string; url: string }[] = [];
  let owner: string | null = null;
  let ownerTitle: string | null = null;
  const ok = pages.filter((p) => p.html || p.text);
  for (const p of ok) {
    for (const e of emailsInHtml(`${p.html}\n${p.text}`)) {
      if (!emails.some((x) => x.email === e)) emails.push({ email: e, url: p.url });
    }
  }
  // About/team pages first for the owner; the home page last.
  for (const p of [...ok.slice(1), ...ok.slice(0, 1)]) {
    const hit = (p.text ? extractOwners(p.text, businessName) : []).map((h) => h.replace(CO_ROLE_TAIL, "")).filter(isLikelyPersonName);
    if (hit.length) {
      owner = hit[0];
      ownerTitle = siteRole(p.text, owner);
      break;
    }
  }
  return { emails, owner, ownerTitle, pages: ok.map((p) => p.url) };
}

const EMPTY_PAGE = { html: "", text: "" };

/** `p`, or `fallback` once `ms` have passed — whichever comes first. */
export function withDeadline<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

/** The whole free scan over an injected page fetch: the home page, then the
 *  pages sitePageLinks picks. lead-io.ts passes the native fetch; the verifier
 *  passes fixtures — the same code either way.
 *
 *  Every page is capped END TO END at `pageDeadlineMs` (website-analyzer's own
 *  timeout stops once the headers arrive, and a site can drip its body for
 *  minutes): a page that runs out of time, or fails, reads as empty. So one
 *  scan takes at most two deadlines (home, then the rest in parallel), it
 *  always completes and is stored, and a stalling site is never scanned again. */
export async function scanSiteWith(
  website: string,
  businessName: string,
  fetchPage: (url: string) => Promise<{ html: string; text: string }>,
  extractOwners: (text: string, businessName: string) => string[],
  pageDeadlineMs: number
): Promise<SiteScan> {
  if (!isPublicHttpUrl(website)) return { emails: [], owner: null, ownerTitle: null, pages: [] };
  const page = (url: string) => withDeadline(fetchPage(url).catch(() => EMPTY_PAGE), pageDeadlineMs, EMPTY_PAGE);
  const home = await page(website);
  const links = sitePageLinks(home.html, website).filter(isPublicHttpUrl);
  const subs = await Promise.all(links.map(async (url) => ({ url, ...(await page(url)) })));
  return siteScanFromPages([{ url: website, ...home }, ...subs], businessName, extractOwners);
}

// ---------------------------------------------------------------------------
// Candidates, ranking, verdicts
// ---------------------------------------------------------------------------

/** The base filters every channel shares, plus calls' Eastern-only rule. */
export function isCandidate(channel: LeadChannel, p: PlaceRow): boolean {
  if (p.businessStatus !== "OPERATIONAL") return false;
  if (!isCallableProspect(p.reviewCount)) return false;
  if (p.state === "QC" || isQuebecLocality(p.locality)) return false;
  if (p.countryCode && p.countryCode !== "US" && p.countryCode !== "CA") return false;
  if (channel === "calls") {
    return CALL_SET.has(p.locality) && EASTERN_ZONES.has(p.timeZone ?? "") && normalizePhone(p.phone) !== null;
  }
  return ALL_SET.has(p.locality);
}

/** Most reviews, then rating (compareProspects), then place id. */
export function compareCandidates(a: PlaceRow, b: PlaceRow): number {
  return (
    compareProspects({ reviews: a.reviewCount, rating: a.rating }, { reviews: b.reviewCount, rating: b.rating }) ||
    (a.googlePlaceId < b.googlePlaceId ? -1 : a.googlePlaceId > b.googlePlaceId ? 1 : 0)
  );
}

export type Need = "phones" | "contacts" | "siteScan" | "validate";
export type RejectReason = "noDomain" | "noOwner" | "noEmail" | "noReceiving" | "noSourcePage" | "cap" | "duplicate";
export interface Budget {
  phones: boolean;
  contacts: boolean;
  validate: boolean;
}
const FULL_BUDGET: Budget = { phones: true, contacts: true, validate: true };

export type Verdict =
  | { ok: true; email?: { email: string; sourceUrl: string }; noSourcePage?: number }
  | { ok: null; need: Need; email?: string; noSourcePage?: number }
  | { ok: false; reason: RejectReason; noSourcePage?: number };

const failedTries = (emails: readonly StoredEmail[]): number =>
  emails.filter((e) => e.status !== null && e.status !== DELIVERABLE).length;
const NONE: ReadonlySet<string> = new Set();

/** Email: a RECEIVING address with the page it is published on. An address
 *  in `taken` (already mailed, or picked for another listing in this batch)
 *  is not a candidate: several listings often share one website, and so one
 *  set of addresses. */
export function emailVerdict(p: CachedPlace, budget: Budget = FULL_BUDGET, taken: ReadonlySet<string> = NONE): Verdict {
  if (p.contactsAt === null) {
    if (!p.domain) return { ok: false, reason: "noDomain" };
    return budget.contacts ? { ok: null, need: "contacts" } : { ok: false, reason: "cap" };
  }
  const all = emailCandidates(p);
  if (all.length === 0) return { ok: false, reason: "noEmail" };
  const cands = all.filter((e) => !taken.has(e.email.toLowerCase()));
  if (cands.length === 0) return { ok: false, reason: "duplicate" };
  const tries = failedTries(p.emails);
  let noSourcePage = 0;
  let failed = 0;
  for (const e of cands) {
    const src = resolveSourceUrl(e, p);
    if ("scan" in src) return { ok: null, need: "siteScan", noSourcePage };
    if ("none" in src) {
      noSourcePage++;
      continue;
    }
    if (e.status === null) {
      if (tries >= MAX_EMAIL_TRIES) return { ok: false, reason: "noReceiving", noSourcePage };
      return budget.validate ? { ok: null, need: "validate", email: e.email, noSourcePage } : { ok: false, reason: "cap", noSourcePage };
    }
    if (e.status === DELIVERABLE) return { ok: true, email: { email: e.email, sourceUrl: src.url }, noSourcePage };
    failed++;
  }
  return { ok: false, reason: failed > 0 ? "noReceiving" : "noSourcePage", noSourcePage };
}

/** LinkedIn: an owner name — Outscraper's contact first, else the free scan. */
export function linkedinVerdict(p: CachedPlace, budget: Budget = FULL_BUDGET): Verdict {
  if (p.ownerName) return { ok: true };
  if (p.contactsAt === null && p.domain && budget.contacts) return { ok: null, need: "contacts" };
  if (needsSiteScan(p)) return { ok: null, need: "siteScan" };
  return { ok: false, reason: p.contactsAt === null && p.domain ? "cap" : "noOwner" };
}

/** Calls: the deliverable email it would use, or the one to validate next. */
export function callsEmail(p: CachedPlace): { email: string | null; validate: string | null } {
  const tries = failedTries(p.emails);
  for (const e of emailCandidates(p)) {
    if (e.status === DELIVERABLE) return { email: e.email, validate: null };
    if (e.status === null) return { email: null, validate: tries < MAX_EMAIL_TRIES ? e.email : null };
  }
  return { email: null, validate: null };
}

/** What a selected calls row still needs before its file is built. A calls
 *  row QUALIFIES on the base filters; these only fill it in. */
export function callsNeeds(p: CachedPlace, budget: Budget = FULL_BUDGET): { need: Need; email?: string }[] {
  const out: { need: Need; email?: string }[] = [];
  if (p.phoneType === null && budget.phones) out.push({ need: "phones" });
  if (p.contactsAt === null) {
    if (p.domain && budget.contacts) out.push({ need: "contacts" });
  } else {
    const v = callsEmail(p).validate;
    if (v && budget.validate) out.push({ need: "validate", email: v });
  }
  return out;
}

/** The one owner a LinkedIn row names ("A & B" → "A"). */
const linkedinOwner = (p: Pick<CachedPlace, "ownerName">): string | null => p.ownerName?.split("&")[0].trim() || null;

/**
 * What makes two Google listings the SAME lead in a channel, beyond the place
 * id the ledger is keyed on: the number dialled, the address mailed, the owner
 * looked up at one business. A multi-location roofer often has several
 * listings sharing one number, one website (so one set of addresses) and one
 * owner — and each is its own place id. Null when there is nothing to key on.
 */
export function leadKey(
  channel: LeadChannel,
  p: Pick<CachedPlace, "phone" | "ownerName" | "domain" | "name">,
  email?: string | null
): string | null {
  if (channel === "calls") return normalizePhone(p.phone);
  if (channel === "email") return email ? email.toLowerCase() : null;
  const owner = linkedinOwner(p);
  return owner ? `${owner.toLowerCase()}|${p.domain ?? p.name.toLowerCase()}` : null;
}

/** The channel's verdict on a candidate, net of `taken` — the leads exported
 *  before in this channel and those this pass already picked. A pass claims
 *  the key of what it picks, so a second listing of the same lead is a
 *  duplicate. Calls qualify on the base filters alone. */
export function judge(channel: LeadChannel, p: CachedPlace, budget: Budget, taken: Set<string>): Verdict {
  const v: Verdict =
    channel === "email" ? emailVerdict(p, budget, taken) : channel === "linkedin" ? linkedinVerdict(p, budget) : { ok: true };
  if (v.ok !== true) return v;
  const key = leadKey(channel, p, v.email?.email);
  if (key && taken.has(key)) return { ok: false, reason: "duplicate", noSourcePage: v.noSourcePage };
  if (key) taken.add(key);
  return v;
}

// ---------------------------------------------------------------------------
// The walk — candidates in rank order → selected, needs, or rejected
// ---------------------------------------------------------------------------

export interface Walk {
  /** Qualified, in rank order, at most the target. */
  selected: CachedPlace[];
  needs: {
    phones: CachedPlace[];
    contacts: CachedPlace[];
    siteScan: CachedPlace[];
    validate: { place: CachedPlace; email: string }[];
  };
  /** Email/LinkedIn candidates walked but not decided yet. */
  undetermined: number;
  /** Calls: selected rows that still need enrichment. */
  unfinished: number;
  rejected: Partial<Record<RejectReason, number>>;
  noSourcePage: number;
  /** The walk ran out of candidates (rather than stopping on enough). */
  exhausted: boolean;
}

/** `exported`: the channel's leadKeys already exported (LeadIO.exportedKeys). */
export function createWalker(channel: LeadChannel, target: number, budget: Budget, exported: ReadonlySet<string> = NONE) {
  const taken = new Set(exported);
  const w: Walk = {
    selected: [],
    needs: { phones: [], contacts: [], siteScan: [], validate: [] },
    undetermined: 0,
    unfinished: 0,
    rejected: {},
    noSourcePage: 0,
    exhausted: false,
  };
  const y = QUALIFY_YIELD[channel];
  const addNeed = (p: CachedPlace, need: Need, email?: string) => {
    if (need === "validate") w.needs.validate.push({ place: p, email: email as string });
    else w.needs[need].push(p);
  };
  const reject = (reason: RejectReason) => {
    w.rejected[reason] = (w.rejected[reason] ?? 0) + 1;
  };
  /** Take one candidate; false = stop walking. */
  const push = (p: CachedPlace): boolean => {
    if (w.selected.length >= target) return false;
    const v = judge(channel, p, budget, taken);
    if (channel === "calls") {
      if (v.ok !== true) {
        reject(v.ok === false ? v.reason : "duplicate");
        return true;
      }
      w.selected.push(p);
      const needs = callsNeeds(p, budget);
      for (const n of needs) addNeed(p, n.need, n.email);
      if (needs.length) w.unfinished++;
      return w.selected.length < target;
    }
    w.noSourcePage += v.noSourcePage ?? 0;
    if (v.ok === true) w.selected.push(p);
    else if (v.ok === null) {
      w.undetermined++;
      addNeed(p, v.need, v.email);
    } else reject(v.reason);
    if (w.selected.length >= target) return false;
    // Enough in flight to expect the target: enrich these before walking on.
    if (w.selected.length + w.undetermined * y >= target) return false;
    return w.undetermined < OUTSCRAPER_BATCH;
  };
  const result = (exhausted: boolean): Walk => ({ ...w, exhausted });
  return { push, result };
}

/** The cache's candidates for a channel, rank order, ledger (and for calls,
 *  Business + SdrProspect) excluded. `fn` returns false to stop. */
export async function forEachCandidate(
  channel: LeadChannel,
  io: Pick<LeadIO, "cachedPlaces" | "ledger" | "knownPlaceIds">,
  fn: (p: CachedPlace) => boolean
): Promise<boolean> {
  const ledger = await io.ledger(channel);
  for (let offset = 0; ; offset += CACHE_PAGE) {
    const rows = await io.cachedPlaces(channel, offset, CACHE_PAGE);
    const cands = rows.filter((p) => isCandidate(channel, p) && !ledger.has(p.googlePlaceId));
    const known = channel === "calls" && cands.length ? await io.knownPlaceIds(cands.map((p) => p.googlePlaceId)) : new Set<string>();
    for (const p of cands) {
      if (known.has(p.googlePlaceId)) continue;
      if (!fn(p)) return false;
    }
    if (rows.length < CACHE_PAGE) return true;
  }
}

export async function walkCache(channel: LeadChannel, target: number, budget: Budget, io: LeadIO): Promise<Walk> {
  const w = createWalker(channel, target, budget, await io.exportedKeys(channel));
  const exhausted = await forEachCandidate(channel, io, w.push);
  return w.result(exhausted);
}

// ---------------------------------------------------------------------------
// Maps pages — never paid twice
// ---------------------------------------------------------------------------

export interface SearchRow {
  locality: string;
  skip: number;
  status: "pending" | "done" | "failed";
  records: number | null;
  updatedAt: number;
}
export interface Page {
  locality: string;
  skip: number;
}

/**
 * The next `count` pages to search: every locality's first page (skipPlaces 0)
 * in list order — biggest markets first — then deeper pages (20, 40 … 380),
 * one depth at a time, only where the page above came back FULL (a short page
 * means the query is exhausted). A done page, or one pending and not timed
 * out, is never searched again; a failed one may be.
 */
export function nextPages(localities: readonly string[], searched: readonly SearchRow[], count: number, now: number): Page[] {
  const out: Page[] = [];
  if (count <= 0) return out;
  const byKey = new Map(searched.map((r) => [`${r.locality}|${r.skip}`, r]));
  const taken = (locality: string, skip: number): boolean => {
    const r = byKey.get(`${locality}|${skip}`);
    if (!r) return false;
    if (r.status === "done") return true;
    return r.status === "pending" && now - r.updatedAt <= TASK_TIMEOUT_MS;
  };
  for (const locality of localities) {
    if (!taken(locality, 0)) out.push({ locality, skip: 0 });
    if (out.length >= count) return out;
  }
  for (let skip = PAGE_SIZE; skip < MAX_SKIP; skip += PAGE_SIZE) {
    for (const locality of localities) {
      const above = byKey.get(`${locality}|${skip - PAGE_SIZE}`);
      if (above?.status !== "done" || (above.records ?? 0) < PAGE_SIZE) continue;
      if (!taken(locality, skip)) out.push({ locality, skip });
      if (out.length >= count) return out;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Estimate and the balance gate
// ---------------------------------------------------------------------------

export interface Units {
  records: number;
  phones: number;
  contacts: number;
  validate: number;
}
export interface CacheTally {
  /** Candidates that already qualify with nothing left to pay for. */
  ready: number;
  /** Candidates already paid for on Maps that still need enrichment. */
  unenriched: number;
}
export interface Estimate {
  channel: LeadChannel;
  target: number;
  fromCache: number;
  expected: Units;
  max: Units;
  expectedUsd: number;
  maxUsd: number;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;
const ceil = (n: number): number => Math.ceil(n - 1e-9);

export function unitsUsd(u: Units): number {
  return round2(
    (u.records * PRICE_USD_PER_1000.records +
      u.phones * PRICE_USD_PER_1000.phones +
      u.contacts * PRICE_USD_PER_1000.contacts +
      u.validate * PRICE_USD_PER_1000.validate) /
      1000
  );
}

/** Where a cached candidate stands for the estimate. `taken` as in judge: a
 *  second listing of a lead already counted (or exported) is not counted. */
export function tallyOf(channel: LeadChannel, p: CachedPlace, taken: Set<string> = new Set()): "ready" | "unenriched" | "rejected" {
  const v = judge(channel, p, FULL_BUDGET, taken);
  if (channel === "calls") return v.ok !== true ? "rejected" : callsNeeds(p).length ? "unenriched" : "ready";
  return v.ok === true ? "ready" : v.ok === null ? "unenriched" : "rejected";
}

/** The cache's candidates for an estimate. Calls take exactly the top N by
 *  rank, so only those N are tallied — a fully enriched place further down
 *  the list will not be the one exported. Email and LinkedIn take the first N
 *  that QUALIFY, so the whole cache counts. */
export async function tallyCache(channel: LeadChannel, target: number, io: LeadIO): Promise<CacheTally> {
  const t: CacheTally = { ready: 0, unenriched: 0 };
  const taken = new Set(await io.exportedKeys(channel));
  await forEachCandidate(channel, io, (p) => {
    const k = tallyOf(channel, p, taken);
    if (k !== "rejected") t[k]++;
    return channel !== "calls" || t.ready + t.unenriched < target;
  });
  return t;
}

/**
 * Expected and maximum spend for N leads, net of the cache:
 *   ready      = cached candidates that already qualify (free)
 *   fromCache  = cached candidates enriched (no Maps cost)
 *   fresh      = new candidates = (N − ready − fromCache × yield) / yield
 *   records    = fresh / BASE_YIELD
 *   enriched   = fromCache + fresh
 * calls: phones + contacts + one validation per enriched candidate
 * email: contacts + one validation; linkedin: contacts (the website scan is free)
 * MAX: the same plan at HALF the expected yield (MAX_FACTOR) — cached
 * candidates first, the rest fresh from Maps, records rounded up to whole
 * pages; enrichment for all of them (calls: N); up to three validations each.
 * So a cache that only looks like enough still leaves room to search on. The
 * run enforces these as hard caps.
 */
export function estimateRun(channel: LeadChannel, target: number, tally: CacheTally): Estimate {
  const y = QUALIFY_YIELD[channel];
  const ready = Math.min(tally.ready, target);
  const need = target - ready;
  const fromCache = Math.min(tally.unenriched, ceil(need / y));
  const fresh = Math.max(0, ceil((need - fromCache * y) / y));
  const records = ceil(fresh / BASE_YIELD);
  const enriched = fromCache + fresh;
  const calls = channel === "calls";
  const expected: Units = {
    records,
    phones: calls ? enriched : 0,
    contacts: enriched,
    validate: channel === "linkedin" ? 0 : enriched,
  };
  const worstEnriched = need === 0 ? 0 : ceil((need / y) * MAX_FACTOR);
  const worstFresh = worstEnriched - Math.min(tally.unenriched, worstEnriched);
  const enrichCap = need === 0 ? 0 : calls ? target : worstEnriched;
  const max: Units = {
    records: ceil(ceil(worstFresh / BASE_YIELD) / PAGE_SIZE) * PAGE_SIZE,
    phones: calls ? enrichCap : 0,
    contacts: enrichCap,
    validate: channel === "linkedin" ? 0 : enrichCap * MAX_EMAIL_TRIES,
  };
  return { channel, target, fromCache: ready, expected, max, expectedUsd: unitsUsd(expected), maxUsd: unitsUsd(max) };
}

const usd = (n: number): string => `$${n.toFixed(2)}`;

/** The start gate: refuse when the balance cannot cover the run's maximum. */
export function startDecision(balance: number | null, est: Pick<Estimate, "maxUsd">): { ok: true } | { ok: false; reason: string } {
  if (balance === null || !Number.isFinite(balance)) return { ok: false, reason: "Could not read the Outscraper balance, so nothing was started." };
  if (balance < est.maxUsd) {
    return { ok: false, reason: `Outscraper balance ${usd(balance)} is below this run's maximum of ${usd(est.maxUsd)}. Nothing was started.` };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Run state (LeadRun.state)
// ---------------------------------------------------------------------------

export const STOP_REASONS = ["target", "exhausted", "cap", "failed"] as const;
export type StopReason = (typeof STOP_REASONS)[number];
export const TASK_KINDS = ["maps", "phones", "contacts", "validate"] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

const n0 = z.number().min(0);
const unitsSchema = z.object({ records: n0, phones: n0, contacts: n0, validate: n0 });

export const runStateSchema = z.object({
  v: z.literal(1),
  /** Outscraper tasks in flight. items: maps [locality, query]; phones
   *  [placeId, e164]; contacts [placeId, domain]; validate [placeId, email]. */
  pending: z.array(
    z.object({
      kind: z.enum(TASK_KINDS),
      id: z.string(),
      url: z.string(),
      at: z.number(),
      skip: z.number().int().min(0),
      items: z.array(z.tuple([z.string(), z.string()])),
    })
  ),
  caps: unitsSchema,
  spent: unitsSchema.extend({ siteScans: n0 }),
  costUsd: n0,
  expectedUsd: n0,
  maxUsd: n0,
  /** Rows ready so far, for the progress bar. */
  done: n0,
  label: z.string(),
  stats: z.record(z.string(), z.number()),
  stop: z.enum(STOP_REASONS).nullable(),
  error: z.string().nullable(),
});
export type RunState = z.infer<typeof runStateSchema>;
export type PendingTask = RunState["pending"][number];
export type RunStatus = "running" | "done" | "failed";

export function initialRunState(est: Estimate): RunState {
  return {
    v: 1,
    pending: [],
    caps: { ...est.max },
    spent: { records: 0, phones: 0, contacts: 0, validate: 0, siteScans: 0 },
    costUsd: 0,
    expectedUsd: est.expectedUsd,
    maxUsd: est.maxUsd,
    done: est.fromCache,
    label: "Starting…",
    stats: {},
    stop: null,
    error: null,
  };
}

/** Stored JSON → state; a shape that no longer parses is a failed run, never
 *  a half-read one. */
export function parseRunState(raw: unknown): RunState | null {
  const r = runStateSchema.safeParse(raw);
  return r.success ? r.data : null;
}

// ---------------------------------------------------------------------------
// The step
// ---------------------------------------------------------------------------

export interface TaskRef {
  id: string;
  url: string;
}

export interface LeadIO {
  now(): number;
  // Outscraper (async tasks: start returns at once, fetchTask reads once)
  startMaps(queries: string[], skip: number, region: "CA" | "US"): Promise<TaskRef>;
  startPhones(phones: string[]): Promise<TaskRef>;
  startContacts(domains: string[]): Promise<TaskRef>;
  startValidate(emails: string[]): Promise<TaskRef>;
  fetchTask(url: string): Promise<{ status: string; data: unknown }>;
  // the free website fetch
  scanSite(website: string, businessName: string): Promise<SiteScan>;
  // the store
  searches(): Promise<SearchRow[]>;
  markSearches(pages: Page[], status: "pending" | "failed", taskId: string | null): Promise<void>;
  /** Insert-only: a place already cached keeps its row and its enrichments. */
  savePlaces(rows: PlaceRow[], pages: (Page & { records: number })[]): Promise<void>;
  /** Cache rows in rank order (most reviews, rating, place id). May pre-filter
   *  on the base filters; isCandidate is applied again here regardless. */
  cachedPlaces(channel: LeadChannel, offset: number, limit: number): Promise<CachedPlace[]>;
  /** Place ids already exported in this channel. */
  ledger(channel: LeadChannel): Promise<Set<string>>;
  /** The leadKey of every lead already exported in this channel: email, the
   *  address each row went to (LeadExport.email); calls and LinkedIn, from
   *  the exported places themselves. */
  exportedKeys(channel: LeadChannel): Promise<Set<string>>;
  /** Of these place ids, those with a Business row (cleared too) or an SdrProspect row. */
  knownPlaceIds(ids: string[]): Promise<Set<string>>;
  placesByIds(ids: string[]): Promise<CachedPlace[]>;
  updatePlaces(patches: PlacePatch[]): Promise<void>;
}

export interface StepResult {
  state: RunState;
  status: RunStatus;
  /** Set when the run is finished: the rows to export, in channel order. */
  finish: CachedPlace[] | null;
}

const flatRows = (data: unknown): Record<string, unknown>[] =>
  (Array.isArray(data) ? (data as unknown[]).flat(2) : []).filter(isObj);
const digits = (s: string): string => s.replace(/\D/g, "");

/** Phone Enricher data → carrier type by the number's digits. */
export function carrierByPhone(data: unknown): Map<string, PhoneType> {
  const out = new Map<string, PhoneType>();
  for (const row of flatRows(data)) {
    const q = str(row.query);
    if (q) out.set(digits(q), toPhoneType(row.carrier_type));
  }
  return out;
}

/** Emails & Contacts data → the record per queried domain. */
export function contactsByDomain(data: unknown): Map<string, Record<string, unknown>> {
  const out = new Map<string, Record<string, unknown>>();
  for (const row of flatRows(data)) {
    const key = (str(row.query) ?? str(row.domain))?.toLowerCase();
    if (key) out.set(key, row);
  }
  return out;
}

/** Email validator data → status per address. */
export function validationByEmail(data: unknown): Map<string, string> {
  const out = new Map<string, string>();
  for (const row of flatRows(data)) {
    const q = str(row.query)?.toLowerCase();
    if (q) out.set(q, (str(row.status) ?? "UNKNOWN").toUpperCase());
  }
  return out;
}

/** A finished Maps task's data → cache rows and each page's record count. */
export function mapsResult(task: Pick<PendingTask, "items" | "skip">, data: unknown): { rows: PlaceRow[]; pages: (Page & { records: number })[]; records: number } {
  let lists: unknown[] = Array.isArray(data) ? data : [];
  // One query can come back unwrapped.
  if (task.items.length === 1 && lists.length > 0 && !Array.isArray(lists[0])) lists = [lists];
  const rows: PlaceRow[] = [];
  const seen = new Set<string>();
  const pages: (Page & { records: number })[] = [];
  let records = 0;
  task.items.forEach(([locality], i) => {
    const recs = Array.isArray(lists[i]) ? (lists[i] as unknown[]) : [];
    records += recs.length;
    pages.push({ locality, skip: task.skip, records: recs.length });
    for (const r of recs) {
      const row = mapRecord(r, locality);
      if (row && !seen.has(row.googlePlaceId)) {
        seen.add(row.googlePlaceId);
        rows.push(row);
      }
    }
  });
  return { rows, pages, records };
}

async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    })
  );
  return out;
}

const EMPTY_SCAN: SiteScan = { emails: [], owner: null, ownerTitle: null, pages: [] };

async function applyTask(t: PendingTask, data: unknown, s: RunState, io: LeadIO, now: number): Promise<void> {
  if (t.kind === "maps") {
    const { rows, pages, records } = mapsResult(t, data);
    await io.savePlaces(rows, pages);
    // Counted once stored: a store that throws leaves the task to be read again.
    s.spent.records += records;
    return;
  }
  const places = new Map((await io.placesByIds(Array.from(new Set(t.items.map(([id]) => id))))).map((p) => [p.googlePlaceId, p]));
  const patches = new Map<string, PlacePatch>();
  const current = (id: string): CachedPlace | null => {
    const p = places.get(id);
    return p ? applyPatch(p, patches.get(id) ?? { googlePlaceId: id }) : null;
  };
  if (t.kind === "phones") {
    const types = carrierByPhone(data);
    for (const [id, phone] of t.items) {
      const p = current(id);
      if (p) patches.set(id, applyPhoneType(p, types.get(digits(phone)) ?? "unknown", now));
    }
  } else if (t.kind === "contacts") {
    const recs = contactsByDomain(data);
    for (const [id, domain] of t.items) {
      const p = current(id);
      if (p) patches.set(id, applyContacts(p, recs.get(domain.toLowerCase()) ?? {}, now));
    }
  } else {
    const statuses = validationByEmail(data);
    for (const [id, email] of t.items) {
      const p = current(id);
      if (p) patches.set(id, applyValidation(p, email, statuses.get(email.toLowerCase()) ?? "UNKNOWN", now));
    }
  }
  if (patches.size) await io.updatePlaces(Array.from(patches.values()));
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** A batch of settled starts → the first refusal, thrown, once every start
 *  that went through has been recorded by the caller. */
function throwFirstRefusal(settled: readonly PromiseSettledResult<unknown>[]): void {
  const refused = settled.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (refused) throw refused.reason;
}
function settledValue<T>(r: PromiseSettledResult<T>): T {
  if (r.status === "rejected") throw r.reason;
  return r.value;
}

/** The walk's free website scans, inline and bounded. How many ran. */
async function scanSites(w: Walk, s: RunState, io: LeadIO, now: number): Promise<number> {
  const batch = w.needs.siteScan.slice(0, SITE_SCANS_PER_STEP);
  if (batch.length === 0) return 0;
  const scans = await mapLimit(batch, SITE_SCAN_CONCURRENCY, (p) => io.scanSite(p.website as string, p.name).catch(() => EMPTY_SCAN));
  await io.updatePlaces(batch.map((p, i) => applySiteScan(p, scans[i], now)));
  s.spent.siteScans += batch.length;
  return batch.length;
}

/** Submit Emails & Contacts / Phone Enricher / validator tasks for the walk's
 *  needs, within what the caps have left. True when anything went out.
 *  Every task that STARTED is recorded (it is billed) before a refusal of
 *  another is thrown — so it is still read and stored. */
async function submitEnrichment(w: Walk, s: RunState, io: LeadIO, now: number): Promise<boolean> {
  const left = (k: keyof Units) => Math.max(0, s.caps[k] - s.spent[k]);
  // One request per kind per step: each query once (two places sharing a
  // domain or a number share the lookup), never past the cap.
  const group = (pairs: [string, string][], kind: "phones" | "contacts" | "validate") => {
    const ids = new Map<string, string[]>();
    for (const [key, id] of pairs) ids.set(key, [...(ids.get(key) ?? []), id]);
    const keys = Array.from(ids.keys()).slice(0, Math.min(OUTSCRAPER_BATCH, left(kind)));
    return { kind, keys, items: keys.flatMap((k) => ids.get(k)!.map((id) => [id, k] as [string, string])) };
  };
  const jobs = [
    { ...group(w.needs.contacts.flatMap((p) => (p.domain ? [[p.domain, p.googlePlaceId] as [string, string]] : [])), "contacts"), start: io.startContacts },
    { ...group(w.needs.phones.flatMap((p) => { const e = normalizePhone(p.phone); return e ? [[e, p.googlePlaceId] as [string, string]] : []; }), "phones"), start: io.startPhones },
    { ...group(w.needs.validate.map((v) => [v.email, v.place.googlePlaceId] as [string, string]), "validate"), start: io.startValidate },
  ].filter((j) => j.keys.length > 0);
  // Started together: a step stays well inside the route's 60 seconds.
  const settled = await Promise.allSettled(jobs.map((j) => j.start(j.keys)));
  settled.forEach((r, i) => {
    if (r.status !== "fulfilled") return;
    const j = jobs[i];
    s.spent[j.kind] += j.keys.length;
    s.pending.push({ kind: j.kind, ...r.value, at: now, skip: 0, items: j.items });
  });
  throwFirstRefusal(settled);
  return jobs.length > 0;
}

/** Submit the next Maps pages for a deficit. "sent", or why not. */
async function submitMaps(
  channel: LeadChannel,
  deficit: number,
  s: RunState,
  io: LeadIO,
  now: number
): Promise<"sent" | "cap" | "exhausted"> {
  const recordsLeft = s.caps.records - s.spent.records;
  const maxPages = Math.floor(recordsLeft / PAGE_SIZE);
  if (maxPages < 1) return "cap";
  const wanted = Math.min(MAX_PAGES_PER_STEP, maxPages, Math.max(1, ceil(deficit / (PAGE_SIZE * BASE_YIELD * QUALIFY_YIELD[channel]))));
  const pages = nextPages(localitiesFor(channel), await io.searches(), wanted, now);
  if (pages.length === 0) return "exhausted";
  // One request per (depth, country): skipPlaces and region are per request.
  const groups = new Map<string, Page[]>();
  for (const p of pages) {
    const key = `${p.skip}|${regionOfLocality(p.locality)}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const list = Array.from(groups.values());
  const settled = await Promise.allSettled(
    list.map((g) => io.startMaps(g.map((p) => searchQuery(p.locality)), g[0].skip, regionOfLocality(g[0].locality)))
  );
  // Every group that STARTED is billed: into the state first (so nothing
  // below can orphan it), then its pages marked in flight. A refused group's
  // pages stay unmarked, free for a later search.
  const started: { pages: Page[]; task: TaskRef }[] = [];
  settled.forEach((r, i) => {
    if (r.status !== "fulfilled") return;
    started.push({ pages: list[i], task: r.value });
    s.pending.push({ kind: "maps", ...r.value, at: now, skip: list[i][0].skip, items: list[i].map((p) => [p.locality, searchQuery(p.locality)] as [string, string]) });
  });
  for (const g of started) await io.markSearches(g.pages, "pending", g.task.id);
  throwFirstRefusal(settled);
  return "sent";
}

/**
 * One bounded step of a run. Never throws for an Outscraper or website
 * failure: the state comes back failed with the reason, and everything stored
 * before the failure stays stored for the next run.
 *
 * A failure STOPS the run, but not before every task it already started — and
 * so already paid for — has been read and stored: until then the run stays
 * running with the error set ("Stopping …"), and each step only reads. A task
 * still unread after TASK_TIMEOUT_MS is given up, as always.
 */
export async function stepRun(run: { channel: LeadChannel; target: number; state: RunState }, io: LeadIO): Promise<StepResult> {
  const s: RunState = structuredClone(run.state);
  const now = io.now();
  const { channel, target } = run;

  /** A Maps task given up: its pages are released for a later search. */
  const release = async (tasks: readonly PendingTask[]) => {
    for (const t of tasks) {
      if (t.kind === "maps") await io.markSearches(t.items.map(([locality]) => ({ locality, skip: t.skip })), "failed", null).catch(() => undefined);
    }
  };
  const fail = async (why: string): Promise<StepResult> => {
    // Only tasks past their deadline can still be here.
    await release(s.pending);
    s.pending = [];
    s.stop = "failed";
    s.error = why;
    s.label = why;
    return { state: s, status: "failed", finish: null };
  };
  const stopping = (): StepResult => {
    s.label = `Stopping (${s.error}) — saving ${s.pending.length} Outscraper result${s.pending.length === 1 ? "" : "s"} already paid for…`;
    return { state: s, status: "running", finish: null };
  };
  const cost = () => {
    s.costUsd = unitsUsd(s.spent);
  };

  try {
    // 1 · read every pending task once; store what finished
    if (s.pending.length) {
      // Every task is read, and every finished one stored, even when another
      // has failed — a result left unread is gone in two hours.
      const queue = s.pending;
      const still: PendingTask[] = [];
      // A read that threw saw nothing yet: Pending, which the deadline bounds.
      const reads = (await Promise.allSettled(queue.map((t) => io.fetchTask(t.url)))).map((r) =>
        r.status === "fulfilled" ? r.value : { status: "Pending", data: null }
      );
      for (let i = 0; i < queue.length; i++) {
        // A task leaves the state only once it is stored (or given up): if
        // storing throws, it is read again next step — never applied twice.
        s.pending = [...still, ...queue.slice(i)];
        const t = queue[i];
        const res = reads[i];
        if (res.status === "Pending" && now - t.at <= TASK_TIMEOUT_MS) still.push(t);
        else if (res.status === "Success") await applyTask(t, res.data, s, io, now);
        else {
          s.error ??=
            res.status === "Pending"
              ? `Outscraper ${t.kind} task ${t.id} still pending after ${TASK_TIMEOUT_MS / 60_000} minutes`
              : `Outscraper ${t.kind} task ${t.id} failed: ${res.status}`;
          await release([t]);
        }
      }
      s.pending = still;
      cost();
      if (still.length) {
        if (s.error) return stopping();
        s.label = "Waiting for Outscraper…";
        return { state: s, status: "running", finish: null };
      }
    }
    // Nothing in flight any more: a failure now ends the run.
    if (s.error) return fail(s.error);

    // 2 · walk the cache
    const left = (k: keyof Units) => s.caps[k] - s.spent[k] > 0;
    const budget: Budget = { phones: left("phones"), contacts: left("contacts"), validate: left("validate") };
    const w = await walkCache(channel, target, budget, io);
    s.done = channel === "calls" ? w.selected.length - w.unfinished : w.selected.length;
    s.stats = {
      selected: w.selected.length,
      undetermined: w.undetermined,
      noSourcePage: w.noSourcePage,
      ...Object.fromEntries(Object.entries(w.rejected).map(([k, v]) => [`rejected_${k}`, v ?? 0])),
    };
    const y = QUALIFY_YIELD[channel];
    const deficit = target - w.selected.length - (channel === "calls" ? 0 : w.undetermined * y);
    let searchStop: "cap" | "exhausted" | null = null;

    // Calls search FIRST and enrich only the final N, so no phone is paid for
    // a row a better-reviewed one then pushes out.
    if (channel === "calls" && w.selected.length < target) {
      const r = await submitMaps(channel, deficit, s, io, now);
      if (r === "sent") {
        s.label = `Searching Google Maps (${w.selected.length} of ${target} found)…`;
        return { state: s, status: "running", finish: null };
      }
      searchStop = r;
    }

    // 3 · free website scans, inline and bounded
    // 4 · paid enrichment for the walk's needs
    // 5 · email / LinkedIn: more Maps pages when the cache ran dry
    // Side by side: each was decided by the walk above, so a step takes the
    // slowest of them, not their sum. Every task that started is in the state
    // before the first failure among them is thrown.
    const [scanR, enrichR, searchR] = await Promise.allSettled([
      scanSites(w, s, io, now),
      submitEnrichment(w, s, io, now),
      channel !== "calls" && w.exhausted && deficit > 0 ? submitMaps(channel, deficit, s, io, now) : Promise.resolve(null),
    ]);
    const scanned = settledValue(scanR);
    const enriched = settledValue(enrichR);
    const searched = settledValue(searchR);
    let worked = false;
    if (scanned > 0) {
      s.label = `Reading ${scanned} websites…`;
      worked = true;
    }
    if (enriched) {
      s.label = `Enriching (${s.done} of ${target} ready)…`;
      worked = true;
    }
    if (searched === "sent") {
      if (!worked) s.label = `Searching Google Maps (${w.selected.length} of ${target} found)…`;
      worked = true;
    } else if (searched) searchStop = searched;

    cost();
    if (worked) return { state: s, status: "running", finish: null };

    // 6 · nothing left to do: finish with what qualified, in channel order
    s.done = w.selected.length;
    s.stop = w.selected.length >= target ? "target" : (searchStop ?? "exhausted");
    s.label =
      s.stop === "target"
        ? `${w.selected.length} of ${target}`
        : `${w.selected.length} of ${target} — ${s.stop === "cap" ? "hit this run's spending cap" : "nothing left to search"}`;
    return { state: s, status: "done", finish: w.selected };
  } catch (e) {
    cost();
    s.error ??= message(e);
    // Tasks already started stay in the state, to be read and stored before
    // the run stops — within their deadline.
    if (s.pending.some((t) => now - t.at <= TASK_TIMEOUT_MS)) return stopping();
    return fail(s.error);
  }
}

// ---------------------------------------------------------------------------
// Finished rows → the file
// ---------------------------------------------------------------------------

const PHONE_COLUMN = new Set(["mobile", "landline", "voip"]);

export function callsRowOf(p: CachedPlace): CallsRow {
  return {
    googlePlaceId: p.googlePlaceId,
    // Only an Outscraper contact with an owner title — never the website guess.
    ownerName: p.ownerSource === "outscraper" ? p.ownerName : null,
    name: p.name,
    phone: p.phone,
    phoneType: p.phoneType && PHONE_COLUMN.has(p.phoneType) ? (p.phoneType as CallsRow["phoneType"]) : null,
    email: callsEmail(p).email,
    address: p.address,
    city: p.city,
    state: p.state,
    website: p.website,
    rating: p.rating,
    reviewCount: p.reviewCount,
  };
}

export function linkedinRowOf(p: CachedPlace): LinkedinRow | null {
  const owner = linkedinOwner(p);
  if (!owner) return null;
  return {
    ownerName: owner,
    title: p.ownerTitle ?? "Owner",
    name: p.name,
    city: p.city,
    state: p.state,
    linkedinUrl: p.linkedinUrl ?? linkedinSearchUrl(owner, p.name),
  };
}

/** `taken`: addresses already mailed or used by an earlier row of the batch. */
export function emailRowOf(p: CachedPlace, taken: ReadonlySet<string> = NONE): EmailRow | null {
  const v = emailVerdict(p, FULL_BUDGET, taken);
  if (v.ok !== true || !v.email) return null;
  return {
    email: v.email.email,
    firstName: firstNameOf(p.ownerName),
    companyName: cleanCompanyName(p.name),
    city: p.city,
    state: p.state,
    website: p.website,
    reviewCount: p.reviewCount,
    sourceUrl: v.email.sourceUrl,
  };
}

/** The run's file. The rows are exactly the run's selected places; a row that
 *  no longer builds (it cannot, short of a hand edit) is left out, never
 *  padded. Email: `mailed` is every address the channel already sent
 *  (LeadExport.email); with it, rows are picked exactly as the walk picked
 *  them — in order, an address never twice. `ledger` is what to write to
 *  LeadExport, one row per exported place, with the address for email. */
export function buildRunFile(
  channel: LeadChannel,
  places: readonly CachedPlace[],
  dateKey: string,
  batchNo: number | null,
  mailed: ReadonlySet<string> = NONE
): { fileName: string; csv: string; rowCount: number; placeIds: string[]; ledger: { googlePlaceId: string; email: string | null }[] } {
  const out = (fileName: string, csv: string, kept: { googlePlaceId: string; email: string | null }[]) => ({
    fileName,
    csv,
    rowCount: kept.length,
    placeIds: kept.map((k) => k.googlePlaceId),
    ledger: kept,
  });
  if (channel === "calls") {
    const rows = places.map(callsRowOf);
    return out(callsFileName(dateKey), buildCallsCsv(rows), places.map((p) => ({ googlePlaceId: p.googlePlaceId, email: null })));
  }
  if (channel === "linkedin") {
    const kept = places.flatMap((p) => {
      const r = linkedinRowOf(p);
      return r ? [{ p, r }] : [];
    });
    return out(linkedinFileName(dateKey), buildLinkedinCsv(kept.map((k) => k.r)), kept.map((k) => ({ googlePlaceId: k.p.googlePlaceId, email: null })));
  }
  const taken = new Set(mailed);
  const kept = places.flatMap((p) => {
    const r = emailRowOf(p, taken);
    const key = r ? leadKey("email", p, r.email) : null;
    if (!r || !key) return [];
    taken.add(key);
    return [{ p, r, key }];
  });
  return out(emailFileName(dateKey, batchNo ?? 1), buildEmailCsv(kept.map((k) => k.r)), kept.map((k) => ({ googlePlaceId: k.p.googlePlaceId, email: k.key })));
}

// ---------------------------------------------------------------------------
// What the card sees
// ---------------------------------------------------------------------------

export interface RunView {
  id: string;
  channel: LeadChannel;
  target: number;
  status: RunStatus;
  done: number;
  label: string;
  costUsd: number;
  expectedUsd: number;
  maxUsd: number;
  rowCount: number | null;
  fileName: string | null;
  stop: StopReason | null;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export function runView(r: {
  id: string;
  channel: string;
  target: number;
  status: string;
  state: unknown;
  rowCount: number | null;
  fileName: string | null;
  createdAt: Date;
  finishedAt: Date | null;
}): RunView {
  const s = parseRunState(r.state);
  return {
    id: r.id,
    channel: (LEAD_CHANNELS as readonly string[]).includes(r.channel) ? (r.channel as LeadChannel) : "calls",
    target: r.target,
    status: r.status === "done" || r.status === "failed" ? r.status : "running",
    done: s?.done ?? 0,
    label: s?.label ?? "",
    costUsd: s?.costUsd ?? 0,
    expectedUsd: s?.expectedUsd ?? 0,
    maxUsd: s?.maxUsd ?? 0,
    rowCount: r.rowCount,
    fileName: r.fileName,
    stop: s?.stop ?? null,
    error: s ? s.error : "Run state could not be read",
    createdAt: r.createdAt.toISOString(),
    finishedAt: r.finishedAt ? r.finishedAt.toISOString() : null,
  };
}
