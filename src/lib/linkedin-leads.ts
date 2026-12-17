// LinkedIn leads — the decision maker's own profile, for any niche we serve.
//
// It searches Google for LinkedIn profiles directly ("owner", the niche, a
// city), so every result is already a real person's page. The older route in
// lead-gen.ts starts from Google Maps and then looks for an owner, which names
// about 1 in 8 and rarely has the profile.
//
// Only people who use LinkedIn come through. Most small owners opened an account
// once and left it, so a person needs a stated network of MIN_NETWORK or more.
//
// PURE: which niches, which search comes next, and what counts as a decision
// maker. The search itself and the database are in linkedin-io.ts, so
// scripts/verify-linkedin-leads.ts proves all of this offline.

import { ALL_LOCALITIES, STATE_CODE_BY_NAME, isOwnerTitle, properName, regionOfLocality, stateCodeOf } from "@/lib/lead-gen";

// ---------------------------------------------------------------------------
// The niches: the "Built for" list on reclaimedhq.net, in its order
// ---------------------------------------------------------------------------

interface Niche {
  label: string;
  /** What goes into the search. Never in quotes: with them, some cities come
   *  back empty. */
  search: string;
  /** A result has to mention the trade… */
  match: RegExp;
  /** …and not one that shares its words. */
  not?: RegExp;
}

const OTHER_RESTORATION = /\b(auto|car|classic|furniture|ecolog\w*|wetland|stream|habitat|art|antique|church|hair|dental|voting)\b/i;

export const NICHES: readonly Niche[] = [
  { label: "Roofing", search: "roofing", match: /\broof/i },
  { label: "Pest control", search: "pest control", match: /\bpests?\b|termite|exterminat|mosquito|\bbugs?\b/i },
  { label: "Water restoration", search: "water damage restoration", match: /restor|water damage|flood|servpro|mitigation/i, not: OTHER_RESTORATION },
  { label: "Garage door repair", search: "garage door", match: /garage ?doors?|overhead doors?/i },
  { label: "Siding", search: "siding company", match: /\bsiding|exteriors?\b/i },
  { label: "Gutters", search: "gutter company", match: /gutter/i },
  { label: "Windows & doors", search: "windows and doors", match: /\bwindows?\b|\bdoors?\b/i, not: /garage|overhead door|microsoft|windows server/i },
  { label: "Fencing", search: "fence company", match: /\bfenc(e|es|ing)\b/i, not: /fencing (club|academy|coach|center|team)|olympic/i },
  { label: "Concrete & masonry", search: "concrete masonry", match: /concrete|mason/i },
  { label: "Pressure washing", search: "pressure washing", match: /(pressure|power|soft)[ -]?wash/i },
  { label: "Tree service", search: "tree service", match: /\btrees?\b|arbor/i },
  { label: "Fire & smoke restoration", search: "fire damage restoration", match: /restor|fire damage|smoke damage|servpro/i, not: OTHER_RESTORATION },
  { label: "Mold remediation", search: "mold remediation", match: /\bmou?ld\b|remediation/i, not: /injection|tooling|\bsoil|cyber|vulnerabilit/i },
  { label: "Plumbing", search: "plumbing", match: /plumb/i },
  { label: "HVAC", search: "HVAC", match: /hvac|heating|cooling|air condition|furnace/i },
  { label: "Electrical", search: "electrical contractor", match: /electric/i, not: /electric (vehicle|car|bike|scooter)s?|general electric/i },
  { label: "Locksmith", search: "locksmith", match: /locksmith|\block (and|&) key|\blocks?\b/i },
];

export const NICHE_LABELS: readonly string[] = NICHES.map((n) => n.label);
export const nicheOf = (label: string): Niche | undefined => NICHES.find((n) => n.label === label);

export const DEFAULT_TARGET = 20;
export const MAX_TARGET = 100;
/** Results asked for per search, 10 free credits. Well-connected owners turn up
 *  as often at the end of a page as at the top. What a run doesn't use is kept
 *  for the next one. */
export const RESULTS_PER_SEARCH = 50;
/** A thin niche must not be able to use up the month's credits in one go. */
export const MAX_SEARCHES_PER_RUN = 25;

/** "20", 20 → 20. Anything outside 1–100 is pulled back in. */
export function clampTarget(v: unknown): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_TARGET) : DEFAULT_TARGET;
}

// ---------------------------------------------------------------------------
// Searches: one niche × one city, never the same one twice
// ---------------------------------------------------------------------------

/** The wordings, best first. Plain words beat quotes and ORs here, and "500+
 *  connections on LinkedIn" makes Google show each person's connection count.
 *  The id is stored with every search; 0 and 1 were the first version's. */
const WORDINGS = [
  { id: 2, role: "CEO founder", expect: 4 },
  { id: 3, role: "owner", expect: 3 },
  { id: 4, role: "president", expect: 3 },
] as const;

const STATE_NAME: Record<string, string> = Object.fromEntries(
  Object.entries(STATE_CODE_BY_NAME).map(([name, code]) => [code, properName(name)])
);

export interface Search {
  locality: string;
  variant: number;
}
export const searchKey = (s: Search): string => `${s.locality}|${s.variant}`;

export function searchQuery(niche: Niche, s: Search): string {
  const [city, code] = s.locality.split(",").map((x) => x.trim());
  const country = regionOfLocality(s.locality) === "CA" ? " Canada" : "";
  const role = WORDINGS.find((w) => w.id === s.variant)?.role ?? WORDINGS[0].role;
  return `site:linkedin.com/in ${role} ${niche.search} ${city} ${STATE_NAME[code] ?? code}${country} 500+ connections on LinkedIn`;
}

/** Searched last: startup founders and executives crowd the trades out here.
 *  New York found 1 or 2 a search in testing where Houston found 6. */
const CROWDED = new Set(["New York, NY", "San Francisco, CA", "San Jose, CA", "Boston, MA", "Seattle, WA", "Washington, DC", "Toronto, ON", "Vancouver, BC"]);
const CITIES = [...ALL_LOCALITIES.filter((l) => !CROWDED.has(l)), ...ALL_LOCALITIES.filter((l) => CROWDED.has(l))];

/** The next search for a niche, or null when there are none left. It uses the
 *  wording that has been finding the most people in this niche, starting from
 *  what each one found in testing, and takes the biggest city not yet done. */
export function nextSearch(done: readonly (Search & { found: number })[]): Search | null {
  const did = new Set(done.map(searchKey));
  const average = ({ id, expect }: (typeof WORDINGS)[number]): number => {
    const own = done.filter((d) => d.variant === id);
    return (own.reduce((sum, d) => sum + d.found, 0) + expect * 2) / (own.length + 2);
  };
  for (const { id } of [...WORDINGS].sort((a, b) => average(b) - average(a))) {
    const locality = CITIES.find((l) => !did.has(searchKey({ locality: l, variant: id })));
    if (locality) return { locality, variant: id };
  }
  return null;
}

// ---------------------------------------------------------------------------
// One search result → one decision maker, or nothing
// ---------------------------------------------------------------------------

export interface LinkedinPerson {
  /** The part after /in/, lowercased: what "no repeats" is checked on. */
  handle: string;
  url: string;
  name: string;
  /** Their role as LinkedIn states it: "Owner at Tri-S Pest Control". */
  role: string;
  /** Only when the result states it. Never the city that was searched. */
  location: string | null;
  /** As stated; LinkedIn stops counting at 500, so 500 means "500+". */
  connections: number | null;
  followers: number | null;
}

/** Fewer than this and it's most likely an account nobody opens. */
export const MIN_NETWORK = 100;

/** "2K followers 500+ connections" → { connections: 500, followers: 2000 }. */
export function networkIn(text: string): Pick<LinkedinPerson, "connections" | "followers"> {
  const c = /(\d[\d,]*)\+? connections?\b/i.exec(text);
  const f = /(\d[\d,]*(?:\.\d+)?)\s?([KM])?\+? followers?\b/i.exec(text);
  const n = (v: string): number => Number(v.replace(/,/g, ""));
  return {
    connections: c ? Math.min(n(c[1]), 500) : null,
    followers: f ? Math.round(n(f[1]) * (/k/i.test(f[2] ?? "") ? 1e3 : /m/i.test(f[2] ?? "") ? 1e6 : 1)) : null,
  };
}

/** Someone who uses LinkedIn. No number stated means no proof, so no. */
export const isOnLinkedin = (p: Pick<LinkedinPerson, "connections" | "followers">): boolean =>
  Math.max(p.connections ?? 0, p.followers ?? 0) >= MIN_NETWORK;

/** The profile handle in a LinkedIn URL. Company pages, posts and people
 *  directories are not profiles, and a uk. or au. address is not our market. */
export function profileHandle(url: string): string | null {
  try {
    const u = new URL(url);
    if (!/^(www\.|ca\.)?linkedin\.com$/i.test(u.hostname)) return null;
    const m = /^\/in\/([^/]+)/.exec(u.pathname);
    return m ? decodeURIComponent(m[1]).toLowerCase() : null;
  } catch {
    return null;
  }
}

const NOT_THE_BOSS =
  /\b(former|formerly|retired|ex|past|previous|previously|seeking|aspiring|looking for|assistant to)\b|\b(product|process|project|home) ?owner\b|\bowner'?s? rep|\bpresident'?s club|\b(hoa|association|chapter|student|class|union|local|division|divisional|regional|area|branch) president\b/i;
const VICE = /\b(vice|v[-. ]+president|vp|svp|evp|avp)\b/i;
const OWNS = /\b(co-?)?(owner|founder|proprietor)\b/i;

/** Owner, founder, president or CEO today. */
export function isDecisionMaker(role: string): boolean {
  if (NOT_THE_BOSS.test(role)) return false;
  if (VICE.test(role) && !OWNS.test(role)) return false;
  return isOwnerTitle(role) || OWNS.test(role) || /\bmanaging (partner|member)\b|\bc\.e\.o\b|\bprincipal (at|of|@)/i.test(role);
}

/** Runs a company that sells TO the trade, not one that does the work. */
const SELLS_TO_THE_TRADE =
  /\b(marketing|advertising|seo|ads agency|agency|saas|software|podcast|magazine|lead gen\w*|leads|recruit\w*|staffing|coach\w*|consult\w*|advisory|association|\w*suppl(?:y|ies|ier)|ai|startup|stealth|y ?combinator|distribut\w*|wholesale|manufactur\w*|attorney|lawyer|law firm|insurance (agency|agent|broker\w*|services)|helping (\w+ )?(roofers|plumbers|contractors|electricians|companies|businesses|owners))\b|\bfor (roofers|plumbers|contractors|electricians|locksmiths|home service\w*)\b/i;

const EMOJI = new RegExp("[\\p{Extended_Pictographic}\\uFE0F]", "gu");
const tidy = (s: string): string =>
  s
    .replace(/\s*[|·-]\s*LinkedIn\s*$/i, "")
    .replace(EMOJI, "")
    .replace(/\s+/g, " ")
    .replace(/[\s|,·-]*(\.{2,}|…)\s*$/, "")
    .replace(/(\s+(and|of|at|the|in|&))+$/i, "")
    .trim();

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** "Jordan Murad, ACE" → "Jordan Murad". Null when it isn't a person's name:
 *  some businesses run a personal profile under the company name. */
function personName(raw: string, niche: Niche): string | null {
  const name = tidy(raw).split(/,|\(|\|/)[0].replace(/^(owner|mr|mrs|ms|dr)\.? /i, "").trim();
  const words = name.split(" ").filter(Boolean);
  if (words.length < 2 || words.length > 5 || /\d/.test(name) || niche.match.test(name)) return null;
  if (/\b(llc|inc|ltd|corp|company|services?|solutions|group)\b/i.test(name)) return null;
  return capital(properName(name) ?? name);
}

const esc = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const TITLE_WORDS =
  /\b(co|sole|business|company|small|owner|founder|president|ceo|c\.e\.o|chief|executive|officer|operator|operating|general|manager|managing|member|partner|principal|proprietor|and|advisor|team|leader|entrepreneur|investor|visionary)\b/gi;

/** A role with no business in it ("Owner") gets the business the result lists
 *  next to it: "Jo Doe. Owner. Caliber Roofing. Winder, Georgia, …". */
function withBusiness(role: string, description: string): string {
  if (/[a-z]/i.test(role.replace(TITLE_WORDS, ""))) return role;
  const listed = /Experience: ([^·]{2,80}?) ·/.exec(description);
  if (listed && !/^self[- ]employed$/i.test(listed[1].trim())) return `${role} at ${listed[1].trim()}`;
  const next = new RegExp(`(?:^|\\. )${esc(role)}\\. ([^·]{2,80}?)\\. (?:[A-Z][a-z]{2} \\d{4} -|[A-Z][^.·]{2,40}, [A-Z]|Greater |\\d)`, "i").exec(description);
  return next && !/^self[- ]employed$/i.test(next[1].trim()) ? `${role} at ${next[1].trim()}` : role;
}

/** Their role: the headline when it says they run it, else the job the result
 *  lists as current ("Founder/CEO. EcoTech Pest Control. Sep 2013 - Present"). */
function currentRole(headline: string, description: string): string | null {
  const first = description.split(/ · |\. (?=[A-Z])/)[0].trim();
  if (isDecisionMaker(headline)) {
    // Google cuts long headlines short; the result's text often has it whole.
    const whole = first.length > headline.length && first.length <= 120 && first.toLowerCase().startsWith(headline.toLowerCase());
    return withBusiness(whole ? first : headline, description);
  }
  const job = /Experience\s*[·:]\s*([^.·]{3,60})\.\s+([^·]{2,80}?)\.\s+[A-Z][a-z]{2} \d{4} - Present/.exec(description);
  if (job && isDecisionMaker(job[1])) return `${job[1].trim()} at ${job[2].trim()}`;
  return first.length <= 90 && /\b(of|at)\b/i.test(first) && isDecisionMaker(first) ? first : null;
}

const CITY = "(?:(?:St|Ft|Mt)\\. )?[A-Z][A-Za-z'’-]+(?: [A-Z][A-Za-z'’-]+){0,3}";
const CITY_STATE = new RegExp(`(${CITY}), ([A-Z][a-z]+(?: [A-Z][a-z]+)?)\\b`, "g");
const ABROAD =
  /(?:, |Location: )(United Kingdom|England|Scotland|Wales|Ireland|Australia|New Zealand|India|Pakistan|South Africa|Nigeria|Kenya|Ghana|Philippines|Malaysia|Singapore|United Arab Emirates|Mexico|Jamaica|Trinidad and Tobago|Germany|France|Spain|Italy|Netherlands|Quebec|Québec)\b/i;

const KNOWN = new Set(ALL_LOCALITIES);

export function locationIn(text: string): string | null {
  for (const m of Array.from(text.matchAll(CITY_STATE))) {
    const code = stateCodeOf({ state: m[2] });
    if (!code) continue;
    // With no punctuation in between, the words before a city run into it:
    // "Lynch Tree Service Lebanon, Tennessee". Keep the part that is a city.
    const words = m[1].split(" ");
    const city = words.map((_, i) => words.slice(i).join(" ")).find((c) => KNOWN.has(`${c}, ${code}`));
    return `${city ?? m[1]}, ${code}`;
  }
  const said = /Location: ([^·|]{2,60}?)(?= ·| \||\.\s|\.?$)/.exec(text)?.[1] ?? /\b(Greater [A-Z][A-Za-z .-]{2,40}? Area)\b/.exec(text)?.[1];
  return said && !/^(United States|Canada|USA)$/i.test(said.trim()) && !/\d/.test(said) ? said.trim() : null;
}

export function personFromResult(r: { url: string; title: string; description: string }, niche: Niche): LinkedinPerson | null {
  const handle = profileHandle(r.url);
  if (!handle) return null;
  const title = tidy(r.title);
  const cut = / [-–—] /.exec(title);
  if (!cut) return null;
  const description = r.description.replace(/\s+/g, " ").trim();
  const everything = `${title} ${description}`;
  if (ABROAD.test(everything)) return null;
  if (!niche.match.test(everything) || niche.not?.test(title)) return null;
  const name = personName(title.slice(0, cut.index), niche);
  const headline = tidy(title.slice(cut.index + cut[0].length)).replace(/\s*\([^)]*$/, "");
  const role = currentRole(headline, description);
  if (!name || !role || SELLS_TO_THE_TRADE.test(`${headline} ${role}`)) return null;
  return {
    handle,
    url: `https://www.linkedin.com/in/${encodeURIComponent(handle)}`,
    name,
    role: capital(role).slice(0, 160),
    location: locationIn(headline ? description.split(headline).join(" | ") : description),
    ...networkIn(description),
  };
}

/** A page of results → the decision makers on it who use LinkedIn, each once. */
export function peopleFromResults(results: readonly { url: string; title: string; description: string }[], niche: Niche): LinkedinPerson[] {
  const seen = new Set<string>();
  return results.flatMap((r) => {
    const p = personFromResult(r, niche);
    if (!p || !isOnLinkedin(p) || seen.has(p.handle)) return [];
    seen.add(p.handle);
    return [p];
  });
}
