// Lead generator → CSV. The three files the Lead generator card hands over:
//
//   calls-YYYY-MM-DD.csv            the dialer list (Eastern-time roofers)
//   linkedin-YYYY-MM-DD.csv         owners to look up on LinkedIn
//   email-batch-YYYY-MM-DD-N.csv    the cold-email batch, every row with the page
//                                   its address was published on (CASL)
//
// Its own module on purpose: call-queue-csv.ts is the GHL export and its columns
// are pinned by verify-export / verify-prospect-ranking. This file only BORROWS
// its cell encoder (formula neutralisation) and its phone normaliser.
//
// PURE — no DB, no fetch — so scripts/verify-lead-generator.ts proves every
// header, order and cleaning rule offline.

import { csvCell, normalizePhone, splitOwnerName } from "@/lib/call-queue-csv";
import { compareProspects, reviewBand } from "@/lib/crm";

// ---------------------------------------------------------------------------
// Headers — exact, in order
// ---------------------------------------------------------------------------

export const CALLS_CSV_HEADERS = [
  "First Name",
  "Last Name",
  "Business Name",
  "Phone",
  "Phone Type",
  "Email",
  "Address",
  "City",
  "State",
  "Website",
  "Industry",
  "Rating",
  "Reviews",
  "Review Band",
  "Tags",
] as const;

export const LINKEDIN_CSV_HEADERS = ["Owner Name", "Title", "Business Name", "City", "State", "LinkedIn URL"] as const;

export const EMAIL_CSV_HEADERS = ["Email", "First Name", "Company Name", "City", "State", "Website", "Reviews", "Source URL"] as const;

/** Every calls row is a roofer — the only niche the generator searches. */
export const LEAD_INDUSTRY = "Roofing";
/** The one tag the GHL dialer workflow triggers on (see call-queue-csv.ts). */
export const CALLS_TAG = "cold-call";

/** A listing's website as a clean link. Outscraper returns some with the query
 *  string percent-encoded into the path (".com/%3Futm_source%3Dgbp"): decode
 *  that, then drop the tracking parameters Google adds (utm_*, gclid, fbclid). */
export function cleanWebsite(u: string | null | undefined): string {
  let s = (u ?? "").trim();
  if (!s) return "";
  const enc = s.search(/%3F/i);
  if (enc !== -1 && !s.includes("?")) {
    try {
      s = `${s.slice(0, enc)}?${decodeURIComponent(s.slice(enc + 3))}`;
    } catch {
      s = s.slice(0, enc);
    }
  }
  try {
    const url = new URL(s);
    for (const k of Array.from(url.searchParams.keys())) {
      if (/^(utm_\w+|gclid|fbclid)$/i.test(k)) url.searchParams.delete(k);
    }
    return url.toString().replace(/\?(?=#|$)/, "");
  } catch {
    return s;
  }
}

// ---------------------------------------------------------------------------
// Row shapes (built by lead-gen.ts from the cached places)
// ---------------------------------------------------------------------------

export type CallPhoneType = "mobile" | "landline" | "voip" | null;

export interface CallsRow {
  googlePlaceId: string;
  /** Owner from an Outscraper contact with an owner title ONLY — never a
   *  website guess. A wrong name on a live call is worse than none. */
  ownerName: string | null;
  name: string;
  phone: string | null;
  phoneType: CallPhoneType;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  website: string | null;
  rating: number | null;
  reviewCount: number | null;
}

export interface LinkedinRow {
  ownerName: string;
  title: string;
  name: string;
  city: string | null;
  state: string | null;
  linkedinUrl: string;
}

export interface EmailRow {
  email: string;
  firstName: string;
  companyName: string;
  city: string | null;
  state: string | null;
  website: string | null;
  reviewCount: number | null;
  sourceUrl: string;
}

// ---------------------------------------------------------------------------
// Cleaning helpers
// ---------------------------------------------------------------------------

// Legal suffixes dropped from a company name used INSIDE an email ("Hi, saw
// Smith Roofing's reviews…"). Word-bounded on both sides by whitespace, a
// comma or the end, so "Co-op Roofing" and "Incline Roofing" survive.
const LEGAL_SUFFIX = /(^|[\s,])(?:l\.?\s?l\.?\s?c|inc|ltd|corp|co)\.?(?=[\s,]|$)/gi;

/**
 * "Smith Roofing LLC - Toronto"   → "Smith Roofing"
 * "ABC Roofing Inc. | Since 1990" → "ABC Roofing"
 * "Toronto Roofing Co."           → "Toronto Roofing"
 *
 * Cut at the first " - ", " – ", " — " or "|" (Google listings carry a city or
 * a slogan after one), drop LLC / L.L.C. / Inc. / Ltd. / Corp. / Co., then tidy
 * the punctuation and spacing left behind. Never returns empty: a name that
 * cleans to nothing comes back trimmed as it was.
 */
export function cleanCompanyName(raw: string | null | undefined): string {
  const original = (raw ?? "").replace(/\s+/g, " ").trim();
  let s = original.split(/\s[-–—]\s|\|/)[0];
  // Twice: "Acme Co. Inc." has two suffixes and the first match consumes the
  // separator the second one needs.
  s = s.replace(LEGAL_SUFFIX, "$1").replace(LEGAL_SUFFIX, "$1");
  s = s
    .replace(/\s+,/g, ",")
    .replace(/,{2,}/g, ",")
    .replace(/\s+/g, " ")
    .replace(/^[\s,.&-]+|[\s,.&-]+$/g, "")
    .trim();
  return s || original;
}

/** The LinkedIn people search for an owner we have a name but no profile for. */
export function linkedinSearchUrl(ownerName: string, businessName: string): string {
  return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${ownerName} ${businessName}`.trim())}`;
}

const HONORIFIC = /^(?:dr|mr|mrs|ms|miss|mx)\.?$/i;

/** "John Smith" → "John"; "Dr. Ana Lopez" → "Ana"; "Dr. Lopez" → "" (a surname
 *  is not a first name); null → "". */
export function firstNameOf(owner: string | null | undefined): string {
  const words = (owner ?? "").split("&")[0].trim().split(/\s+/).filter(Boolean);
  if (words.length > 0 && HONORIFIC.test(words[0])) return words.length >= 3 ? words[1] : "";
  return words[0] ?? "";
}

/** YYYY-MM-DD in America/Toronto — the operator's day, whatever the server's. */
export function torontoDateKey(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

const safeDate = (dateKey: string): string => (/^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? dateKey : "undated");

export function callsFileName(dateKey: string): string {
  return `calls-${safeDate(dateKey)}.csv`;
}
export function linkedinFileName(dateKey: string): string {
  return `linkedin-${safeDate(dateKey)}.csv`;
}
/** N is this operator's email batch number overall: 1, 2, 3 … */
export function emailFileName(dateKey: string, batchNo: number): string {
  return `email-batch-${safeDate(dateKey)}-${Math.max(1, Math.floor(batchNo))}.csv`;
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

interface Column<R> {
  header: string;
  /** False only for values this module builds to a fixed shape (E.164 phone,
   *  numbers, constants). Everything that came from Google or a website is
   *  untrusted and gets formula-neutralised. */
  untrusted?: boolean;
  value: (r: R) => unknown;
}

function build<R>(columns: Column<R>[], rows: readonly R[]): string {
  const lines = [columns.map((c) => csvCell(c.header, false)).join(",")];
  for (const r of rows) lines.push(columns.map((c) => csvCell(c.value(r), c.untrusted ?? true)).join(","));
  return lines.join("\r\n") + "\r\n";
}

const rating = (n: number | null): string => (typeof n === "number" && n > 0 ? n.toFixed(1) : "");

const CALLS_COLUMNS: Column<CallsRow>[] = [
  { header: "First Name", value: (r) => splitOwnerName(r.ownerName).first },
  { header: "Last Name", value: (r) => splitOwnerName(r.ownerName).last },
  { header: "Business Name", value: (r) => r.name },
  // E.164 always starts with "+": neutralising it would hand the dialer an
  // apostrophe (see csvCell).
  { header: "Phone", untrusted: false, value: (r) => normalizePhone(r.phone) ?? "" },
  { header: "Phone Type", untrusted: false, value: (r) => r.phoneType ?? "" },
  { header: "Email", value: (r) => r.email ?? "" },
  { header: "Address", value: (r) => r.address ?? "" },
  { header: "City", value: (r) => r.city ?? "" },
  { header: "State", value: (r) => r.state ?? "" },
  { header: "Website", value: (r) => cleanWebsite(r.website) },
  { header: "Industry", untrusted: false, value: () => LEAD_INDUSTRY },
  { header: "Rating", untrusted: false, value: (r) => rating(r.rating) },
  { header: "Reviews", untrusted: false, value: (r) => r.reviewCount ?? "" },
  { header: "Review Band", untrusted: false, value: (r) => reviewBand(r.reviewCount) ?? "" },
  { header: "Tags", untrusted: false, value: () => CALLS_TAG },
];

/** Mobile first (the owner's own phone), then most reviews, then rating, then
 *  place id so two builds of the same rows are byte-identical. */
export function compareCallsRows(a: CallsRow, b: CallsRow): number {
  const mob = (r: CallsRow) => (r.phoneType === "mobile" ? 0 : 1);
  return (
    mob(a) - mob(b) ||
    compareProspects({ reviews: a.reviewCount, rating: a.rating }, { reviews: b.reviewCount, rating: b.rating }) ||
    (a.googlePlaceId < b.googlePlaceId ? -1 : a.googlePlaceId > b.googlePlaceId ? 1 : 0)
  );
}

export function buildCallsCsv(rows: readonly CallsRow[]): string {
  return build(CALLS_COLUMNS, [...rows].sort(compareCallsRows));
}

const LINKEDIN_COLUMNS: Column<LinkedinRow>[] = [
  { header: "Owner Name", value: (r) => r.ownerName },
  { header: "Title", value: (r) => r.title },
  { header: "Business Name", value: (r) => r.name },
  { header: "City", value: (r) => r.city ?? "" },
  { header: "State", value: (r) => r.state ?? "" },
  { header: "LinkedIn URL", value: (r) => r.linkedinUrl },
];

export function buildLinkedinCsv(rows: readonly LinkedinRow[]): string {
  return build(LINKEDIN_COLUMNS, rows);
}

const EMAIL_COLUMNS: Column<EmailRow>[] = [
  { header: "Email", value: (r) => r.email },
  { header: "First Name", value: (r) => r.firstName },
  { header: "Company Name", value: (r) => r.companyName },
  { header: "City", value: (r) => r.city ?? "" },
  { header: "State", value: (r) => r.state ?? "" },
  { header: "Website", value: (r) => cleanWebsite(r.website) },
  { header: "Reviews", untrusted: false, value: (r) => r.reviewCount ?? "" },
  { header: "Source URL", value: (r) => r.sourceUrl },
];

export function buildEmailCsv(rows: readonly EmailRow[]): string {
  return build(EMAIL_COLUMNS, rows);
}
