// Instagram partners: accounts of people who could send home service clients.
// Agencies, coaches and CRM consultants who already work with any trade the
// site sells to (owner ruling, 2026-12-29; it was roofers only before).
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
// The trades: the "Built for" list on reclaimedhq.net
// ---------------------------------------------------------------------------

interface Trade {
  /** As the site says it. */
  label: string;
  /** Who they are, in a DM: "You know a bunch of roofers". */
  who: string;
  /** What goes into a search. */
  search: string;
  /** A name or bio that means this trade. Handles run words together
   *  ("pestcontrolseo"), so the spaces are optional. */
  match: RegExp;
  /** …and what shares its words but isn't it. */
  not?: RegExp;
}

/** In the order they are searched: the ones most agencies work with first. */
export const TRADES: readonly Trade[] = [
  { label: "HVAC", who: "HVAC companies", search: "HVAC", match: /hvac|air ?condition|heating (&|and|\+) (cooling|air)|furnace/i },
  { label: "Plumbing", who: "plumbers", search: "plumbing", match: /plumb/i },
  { label: "Pest control", who: "pest control companies", search: "pest control", match: /pest ?control|exterminat|termite/i },
  { label: "Pressure washing", who: "pressure washing companies", search: "pressure washing", match: /(pressure|power|soft)[ -]?wash|exterior ?clean/i },
  { label: "Water restoration", who: "restoration companies", search: "water damage restoration", match: /water ?damage|restoration ?(compan|contractor|business|market|industry|owner)|(flood|storm|property|disaster) ?restoration/i, not: /(hair|skin|smile|dental|auto|car|classic|furniture|antique|photo|art)[ -]?restoration/i },
  { label: "Electrical", who: "electricians", search: "electrician", match: /electrician|electrical/i },
  { label: "Tree service", who: "tree service companies", search: "tree service", match: /tree ?(service|care|removal|trimm|compan)|arborist/i },
  { label: "Garage door repair", who: "garage door companies", search: "garage door", match: /garage ?door|overhead ?door/i },
  { label: "Concrete & masonry", who: "concrete companies", search: "concrete", match: /masonry|concrete(?! (plan|result|step|strateg|proof|example|idea|goal|evidence))/i },
  { label: "Fencing", who: "fence companies", search: "fence company", match: /fenc(e|ing) ?(compan|contractor|business|install|builder|market|seo|lead)/i },
  { label: "Gutters", who: "gutter companies", search: "gutter company", match: /gutter/i },
  { label: "Siding", who: "siding companies", search: "siding company", match: /\bsiding/i },
  { label: "Windows & doors", who: "window and door companies", search: "window and door", match: /windows? ?(&|and|\+) ?doors?|window ?(compan|contractor|replacement|install)/i },
  { label: "Locksmith", who: "locksmiths", search: "locksmith", match: /locksmith/i },
  { label: "Fire & smoke restoration", who: "restoration companies", search: "fire damage restoration", match: /(fire|smoke) ?(damage|restoration)/i },
  { label: "Mold remediation", who: "mold remediation companies", search: "mold remediation", match: /mou?ld ?(remediation|removal|inspection)/i },
  { label: "Roofing", who: "roofers", search: "roofing", match: /roof/i },
];

/** Works with these trades without naming one, or names software only they use. */
const ANY_TRADE = /contractor|home[- ]?services?|home ?improvement|blue[- ]?collar|tradesm[ae]n|tradespeople|skilled ?trades|\b(in|for) the trades\b|service ?titan|housecall ?pro|jobnimbus|acculynx/i;

const tradesIn = (text: string): Trade[] => TRADES.filter((t) => t.match.test(text) && !t.not?.test(text));
const servesTrades = (shown: string): boolean => ANY_TRADE.test(shown) || tradesIn(shown).length > 0;

// ---------------------------------------------------------------------------
// The three types
// ---------------------------------------------------------------------------

interface PartnerType {
  id: string;
  /** On the card: "Agencies". */
  label: string;
  /** On a row: "Agency". */
  one: string;
  /** What goes after site:instagram.com, in the order they are tried: home
   *  service as a whole, then every trade. */
  phrases: readonly string[];
  /** The name or bio has to say this is what they do. */
  fit: RegExp;
}

export const PARTNER_TYPES: readonly PartnerType[] = [
  {
    id: "agencies",
    label: "Agencies",
    one: "Agency",
    phrases: ["home service marketing agency", "contractor marketing agency", ...TRADES.map((t) => `${t.search} marketing agency`)],
    fit: /marketing|seo|agency|advertis|lead ?gen|\bleads\b|web ?design|websites?\b|digital|\bppc\b|social media|branding|\bads\b/i,
  },
  {
    id: "coaches",
    label: "Coaches",
    one: "Coach",
    phrases: ["home service business coach", "contractor business coach", ...TRADES.map((t) => `${t.search} business coach`)],
    fit: /coach|consult|mentor|training|trainer|mastermind|academy|speaker/i,
  },
  {
    id: "crm",
    label: "CRM consultants",
    one: "CRM consultant",
    phrases: ["CRM for contractors", "automation for contractors", "GoHighLevel home services", "ServiceTitan consultant", "Jobber consultant", "Housecall Pro consultant", "JobNimbus consultant", "AccuLynx consultant", ...TRADES.map((t) => `GoHighLevel ${t.search}`)],
    fit: /\bcrm\b|go ?high ?level|\bghl\b|service ?titan|\bjobber\b|housecall ?pro|jobnimbus|acculynx|automation|automate|workflows?|zapier|software/i,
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

/** How a home service company talks about itself. These are prospects, not
 *  partners. */
const TRADE_COMPANY = /\blicensed\b|\binsured\b|\bbonded\b|free estimates?|free (roof )?inspections?|residential (&|and|\+) commercial|commercial (&|and|\+) residential|family[- ]owned|same[- ]day (service|repair)|24[/ ]?7 (emergency|repair)|call (us |today |now )*for a (free )?quote/i;

export type Drop = "not an account" | "a home service company" | "not this type" | "no home service" | "under 500 followers" | "over 100K followers";

/** Read one Google result. An account is kept when its name or bio fits the
 *  type AND it says they work with home service or one of its trades. */
export function readResult(r: SearchResult, type: PartnerType): { account: PartnerAccount } | { drop: Drop } {
  const handle = handleOfResult(r);
  if (!handle) return { drop: "not an account" };
  const title = tidy(r.title);
  const snippet = tidy(r.description);
  const name = nameIn(title, snippet);
  const bio = bioIn(snippet);
  // What Google shows of the account: its name, its handle and its bio.
  const shown = `${name ?? ""} ${handle.replace(/[._]/g, " ")} ${handle} ${bio} ${snippet}`.replace(/Instagram photos and videos/gi, " ");
  if (TRADE_COMPANY.test(shown)) return { drop: "a home service company" };
  if (!type.fit.test(shown)) return { drop: "not this type" };
  if (!servesTrades(shown)) return { drop: "no home service" };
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
  first: [
    "Yo, skipping the part where I pretend to love your last post.",
    "You know a bunch of {niche}. I install custom AI infrastructure into their backend. If you intro me to one, they sign, you get 20% of what they pay upfront.",
    "You don't sell it and you don't do any of the work.",
    "You in or nah?",
  ].join("\n\n"),
  followUp: "Yo, it's the 20% guy. Still down if you are.",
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

const HOME_SERVICE = "home service businesses";
/** "roofers", "roofers and plumbers", "HVAC and pest control companies". */
function sayWho(trades: readonly Trade[]): string | null {
  const who = Array.from(new Set(trades.map((t) => t.who)));
  if (!who.length) return null;
  if (who.length > 2) return HOME_SERVICE;
  const companies = who.filter((w) => w.endsWith(" companies"));
  if (companies.length === 2) return `${companies[0].replace(/ companies$/, "")} and ${companies[1]}`;
  return [...who.filter((w) => !companies.includes(w)), ...companies].join(" and ");
}

/** Who this account works with, as a DM says it. Its name and handle are asked
 *  first, then its bio. One or two trades are named. More than that, or none
 *  that it states, is home service as a whole: it is never guessed. */
export function worksWith({ name, handle, bio }: Pick<PartnerAccount, "name" | "handle" | "bio">): string {
  const called = `${name ?? ""} ${handle.replace(/[._]/g, " ")} ${handle}`;
  const general = /home[- ]?services?/i;
  const byName = sayWho(tradesIn(called));
  if (byName) return byName;
  if (general.test(called) || general.test(bio)) return HOME_SERVICE;
  return sayWho(tradesIn(bio)) ?? (/contractor/i.test(`${called} ${bio}`) ? "contractors" : HOME_SERVICE);
}

export const fillTemplate = (template: string, to: Pick<PartnerAccount, "name" | "handle" | "bio">): string =>
  template.split("{name}").join(dmName(to.name, to.handle)).split("{niche}").join(worksWith(to));
