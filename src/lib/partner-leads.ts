// Instagram partners: accounts of people who could send roofing clients.
// Agencies, coaches and CRM consultants who already work with roofers.
//
// Everything comes from Google results ("site:instagram.com" plus a phrase),
// read from each result's title and snippet. instagram.com is never fetched,
// there is no Instagram API and no paid scraper. Following and DMing is done
// by hand.
//
// PURE: which phrases, which search comes next, how a result is read and who
// is kept. The search itself and the database are in partner-io.ts, so
// scripts/verify-partners.ts proves all of this offline.

import type { SearchResult } from "@/lib/linkedin-leads";

// ---------------------------------------------------------------------------
// The three types
// ---------------------------------------------------------------------------

interface PartnerType {
  id: string;
  /** On the card: "Agencies". */
  label: string;
  /** On a row: "Agency". */
  one: string;
  /** What goes after site:instagram.com, in the order they are tried. */
  phrases: readonly string[];
  /** The name or bio has to say this is what they do. */
  fit: RegExp;
}

export const PARTNER_TYPES: readonly PartnerType[] = [
  {
    id: "agencies",
    label: "Agencies",
    one: "Agency",
    phrases: ["roofing marketing", "roofing SEO", "marketing for roofers", "roofer marketing agency", "google ads for roofers", "contractor marketing agency", "home service marketing"],
    fit: /marketing|seo|agency|advertis|lead ?gen|\bleads\b|web ?design|websites?\b|digital|\bppc\b|social media|branding|\bads\b/i,
  },
  {
    id: "coaches",
    label: "Coaches",
    one: "Coach",
    phrases: ["roofing coach", "roofing business coach", "roofing sales training", "roofing mastermind", "contractor business coach", "home service business coach"],
    fit: /coach|consult|mentor|training|trainer|mastermind|academy|speaker/i,
  },
  {
    id: "crm",
    label: "CRM consultants",
    one: "CRM consultant",
    phrases: ["GoHighLevel roofing", "JobNimbus consultant", "AccuLynx consultant", "CRM for contractors", "automation for contractors"],
    fit: /\bcrm\b|go ?high ?level|\bghl\b|jobnimbus|acculynx|automation|automate|workflows?|zapier|software/i,
  },
];

export const typeOf = (id: string): PartnerType | undefined => PARTNER_TYPES.find((t) => t.id === id);
export const typeName = (id: string): string => typeOf(id)?.one ?? id;

export const DEFAULT_TARGET = 10;
export const MAX_TARGET = 50;
/** A run stops here even if it is short. */
export const MAX_SEARCHES_PER_RUN = 25;
/** One page of Google results, one search. */
export const RESULTS_PER_SEARCH = 10;
/** How deep to go on one phrase. */
export const MAX_PAGES = 5;
export const MIN_FOLLOWERS = 500;
export const MAX_FOLLOWERS = 100_000;

/** "10", 10 → 10. Anything outside 1–50 is pulled back in. */
export function clampTarget(v: unknown): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_TARGET) : DEFAULT_TARGET;
}

// ---------------------------------------------------------------------------
// Searches: one phrase × one page, never the same one twice
// ---------------------------------------------------------------------------

export interface Search {
  query: string;
  page: number;
}
export const searchQuery = (phrase: string): string => `site:instagram.com ${phrase}`;

/** The next search for a type, or null when there are none left. Every phrase
 *  gets its first page before any gets a second, and a phrase whose last page
 *  came back short is not asked for another. */
export function nextSearch(type: PartnerType, done: readonly (Search & { results: number })[]): Search | null {
  const did = new Map(done.map((d) => [`${d.query}|${d.page}`, d.results] as const));
  for (let page = 1; page <= MAX_PAGES; page++) {
    for (const phrase of type.phrases) {
      const query = searchQuery(phrase);
      if (did.has(`${query}|${page}`)) continue;
      const before = page === 1 ? RESULTS_PER_SEARCH : did.get(`${query}|${page - 1}`);
      if (before !== undefined && before >= RESULTS_PER_SEARCH - 2) return { query, page };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// One search result → one account, or the reason it was left out
// ---------------------------------------------------------------------------

export interface PartnerAccount {
  /** Lowercased: what "never the same handle twice" is checked on. */
  handle: string;
  url: string;
  /** Null when the result states none; the handle is shown instead. */
  name: string | null;
  /** Null when the snippet gives no count. Shown as "unknown". */
  followers: number | null;
  bio: string;
  website: string | null;
}

/** Posts, reels and Instagram's own pages. None of these is an account. */
const NOT_A_HANDLE = new Set(["p", "reel", "reels", "explore", "stories", "tv", "accounts", "about", "developer", "directory", "legal", "web", "popular", "press", "api", "download"]);

/** The handle is the first part of the path. A longer path is a post, a reel
 *  or a tab, and is skipped. */
export function handleOf(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (!/^(www\.|m\.)?instagram\.com$/i.test(u.hostname)) return null;
  const parts = u.pathname.split("/").filter(Boolean);
  if (parts.length !== 1) return null;
  const handle = parts[0].toLowerCase();
  return !NOT_A_HANDLE.has(handle) && /^[a-z0-9._]{1,30}$/.test(handle) ? handle : null;
}

/** A profile's title ends with its handle: "Roof Growth (@roofgrowth)". A
 *  post's or a reel's title is its caption. */
const PROFILE_TITLE = /\(@([A-Za-z0-9._]{1,30})\)\s*(?:[•·|-]\s*Instagram photos and videos)?\s*$/;

/** The handle of the account a result is. Google sometimes hides the address
 *  behind its own redirect; then the handle is the one the profile's title
 *  states. Anything else on instagram.com (a post, a reel, a tab) is skipped. */
export function handleOfResult(r: Pick<SearchResult, "url" | "title">): string | null {
  const direct = handleOf(r.url);
  if (direct) return direct;
  if (!/^https:\/\/www\.google\.com\/goto\?/.test(r.url)) return null;
  const handle = PROFILE_TITLE.exec(r.title.trim())?.[1].toLowerCase();
  return handle && !NOT_A_HANDLE.has(handle) ? handle : null;
}

/** "12.5K Followers" → 12500, "1,204 followers" → 1204. */
export function followersIn(text: string): number | null {
  const m = /(\d[\d.,]*)\s*([km])?\+?\s*followers/i.exec(text);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  const unit = (m[2] ?? "").toLowerCase();
  return Math.round(n * (unit === "k" ? 1_000 : unit === "m" ? 1_000_000 : 1));
}

/** "12.5K", "850", or "unknown" when the snippet gave no count. */
export function followersLabel(n: number | null): string {
  if (n === null) return "unknown";
  if (n < 1000) return String(n);
  const k = n / 1000;
  return `${k >= 100 || Number.isInteger(k) ? Math.round(k) : k.toFixed(1).replace(/\.0$/, "")}K`;
}

const tidy = (s: string): string => s.replace(/\s+/g, " ").trim();

/** "Roof Growth (@roofgrowth) • Instagram photos and videos" → "Roof Growth". */
export function nameIn(title: string, snippet: string): string | null {
  const inTitle = /^(.*?)\s*\(@[\w.]+\)/.exec(title);
  const inSnippet = /\bfrom\s+([^()"“]{2,70}?)\s*\(@[\w.]+\)/.exec(snippet) ?? /[-–—]\s+([^()"“]{2,70}?)\s*\(@[\w.]+\)/.exec(snippet);
  const name = tidy((inTitle?.[1] || inSnippet?.[1] || "").replace(/[•·|]\s*$/, ""));
  return name && /[A-Za-z0-9]/.test(name) ? name : null;
}

/** The bio as the snippet shows it: what is left once the counts and
 *  Instagram's own wording are taken off. */
export function bioIn(snippet: string): string {
  const quoted = /on Instagram: ["“]([\s\S]+?)["”]?\s*$/.exec(snippet);
  if (quoted) return tidy(quoted[1]);
  return tidy(
    snippet
      .replace(/^[\d.,km+\s]*followers[,·•\s]*[\d.,km+\s]*following[,·•\s]*[\d.,km+\s]*posts\s*[-–—·•]?\s*/i, "")
      .replace(/See Instagram photos and videos from[\s\S]*$/i, "")
      .replace(/^[^()]{0,70}\(@[\w.]+\)\s*(on Instagram)?[:.]?\s*/i, "")
      // Instagram's own button, which Google sometimes reads as part of the bio.
      .replace(/\s+Follow\.?$/, "")
  );
}

const SITE = /(?:https?:\/\/)?(?:www\.)?((?:[a-z0-9-]+\.)+(?:com|net|org|io|co|ca|us|ai|agency|marketing|biz|info|pro|me|ee|app|link|site|online)(?:\/[^\s"'“”)]*)?)/gi;

/** The first web address the bio shows, without the scheme. Never an email
 *  address and never instagram.com itself. */
export function websiteIn(text: string): string | null {
  SITE.lastIndex = 0;
  for (let m = SITE.exec(text); m; m = SITE.exec(text)) {
    const before = text[m.index - 1] ?? "";
    const site = m[1].replace(/[.,;:!?…]+$/, "");
    if (before !== "@" && !/^instagram\.com/i.test(site)) return site.toLowerCase();
  }
  return null;
}

const TRADE = /roof|contractor|home[- ]?services?/i;
/** How a roofing company talks about itself. These are prospects, not partners. */
const ROOFING_COMPANY = /\blicensed\b|\binsured\b|free estimates?|free (roof )?inspections?|residential (&|and|\+) commercial|call (us |today |now )*for a (free )?quote/i;

export type Drop = "not an account" | "a roofing company" | "not this type" | "no roofers or contractors" | "under 500 followers" | "over 100K followers";

/** Read one Google result. An account is kept when its name or bio fits the
 *  type AND mentions roofing, roofers, contractors or home service. */
export function readResult(r: SearchResult, type: PartnerType): { account: PartnerAccount } | { drop: Drop } {
  const handle = handleOfResult(r);
  if (!handle) return { drop: "not an account" };
  const title = tidy(r.title);
  const snippet = tidy(r.description);
  const name = nameIn(title, snippet);
  const bio = bioIn(snippet);
  // What Google shows of the account: its name, its handle and its bio.
  const shown = `${name ?? ""} ${handle.replace(/[._]/g, " ")} ${handle} ${bio} ${snippet}`.replace(/Instagram photos and videos/gi, " ");
  if (ROOFING_COMPANY.test(shown)) return { drop: "a roofing company" };
  if (!type.fit.test(shown)) return { drop: "not this type" };
  if (!TRADE.test(shown)) return { drop: "no roofers or contractors" };
  const followers = followersIn(snippet);
  if (followers !== null && followers < MIN_FOLLOWERS) return { drop: "under 500 followers" };
  if (followers !== null && followers > MAX_FOLLOWERS) return { drop: "over 100K followers" };
  return { account: { handle, url: `https://www.instagram.com/${handle}/`, name, followers, bio, website: websiteIn(`${bio} ${snippet}`) } };
}

/** The accounts worth keeping in one page of results, each handle once. */
export function accountsFromResults(results: readonly SearchResult[], type: PartnerType): PartnerAccount[] {
  const seen = new Set<string>();
  const kept: PartnerAccount[] = [];
  for (const r of results) {
    const read = readResult(r, type);
    if ("account" in read && !seen.has(read.account.handle)) {
      seen.add(read.account.handle);
      kept.push(read.account);
    }
  }
  return kept;
}

// ---------------------------------------------------------------------------
// DM templates
// ---------------------------------------------------------------------------

export interface Templates {
  first: string;
  followUp: string;
}

export const DEFAULT_TEMPLATES: Templates = {
  first:
    "Hey {name}, love what you're doing for roofers. I install custom AI infrastructure that answers every call and follows up every quote, so the leads you get them actually turn into jobs. I pay partners 20% of setup on every roofer they send. Open to a quick chat?",
  followUp: "Hey {name}, any thoughts on this? Happy to show you what it does for a roofer in 10 minutes.",
};
export const MAX_TEMPLATE = 1000;

/** The first word of the display name, or the handle if there isn't one. */
export function dmName(name: string | null, handle: string): string {
  for (const word of (name ?? "").split(/\s+/)) {
    const clean = word.replace(/^[^A-Za-z0-9À-ɏ]+|[^A-Za-z0-9À-ɏ]+$/g, "");
    if (clean) return clean;
  }
  return handle;
}

export const fillTemplate = (template: string, name: string | null, handle: string): string => template.split("{name}").join(dmName(name, handle));
