// Broker, the free email sources: how each one's answer is read. No IO here;
// broker-email-io.ts sends the requests, broker-io.ts decides when.
//
//   - four email finders, asked in turn with the decision maker's name and the
//     company's domain. None charges for a miss.
//   - one mailbox checker, which says whether an address exists.
//   - for freight, the company's own federal filing (the FMCSA Company Census
//     File): officers, and the address they filed.
//
// An answer is only ever read. Nothing here builds an address.

import { isLikelyPersonName, plausibleEmail } from "@/lib/lead-gen";
import { nameKey, nameWords, plainName, type Check, type FinderId, type Person } from "@/lib/broker";

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const yes = (v: unknown): boolean => v === true || v === "true";

// ---------------------------------------------------------------------------
// Finders
// ---------------------------------------------------------------------------

export interface FinderHit {
  email: string;
  /** What the finder itself says of the mailbox. */
  status: Check;
  /** A page the finder says it saw the address on, when it names one. */
  seenAt: string | null;
}

/** "quota": its free allowance is used up. "rate": slow down. "key": the key
 *  was refused. "failed": no usable answer; nothing was charged, ask again
 *  another time. */
export type Refusal = "quota" | "rate" | "key" | "failed";
export type FinderRead = { ok: true; hit: FinderHit | null } | { ok: false; reason: Refusal };

const hit = (email: unknown, status: Check, seenAt: string | null = null): FinderHit | null => {
  const e = str(email).toLowerCase();
  return plausibleEmail(e) ? { email: e, status, seenAt } : null;
};

/** Datagma, GET /v8/findEmail. It charges only for an address it verified.
 *  Its docs print no example answer; live, a found address comes as
 *  { email, status: "Valid", cachAll: null } and nobody found as
 *  { email: null, status: "NotFound" } (`cachAll` is their spelling). An
 *  answer that is an error message is not taken for "nobody found". */
export function datagmaRead(status: number, json: unknown): FinderRead {
  if (status === 402) return { ok: false, reason: "quota" };
  if (status === 429) return { ok: false, reason: "rate" };
  if (status === 401 || status === 403) return { ok: false, reason: "key" };
  const j = obj(json);
  if (status !== 200 || (!("email" in j) && "message" in j)) return { ok: false, reason: "failed" };
  const said = str(j.status).toLowerCase();
  const check: Check = yes(j.cachAll) ? "catchAll" : /^(verified|valid)$/.test(said) ? "valid" : "unknown";
  return { ok: true, hit: hit(j.email, check) };
}

/** Prospeo, POST /enrich-person with only_verified_email: it answers, and
 *  charges, only when it has a verified address. Nobody found is a 400 that
 *  says NO_MATCH; so are a spent allowance and a refused key. */
export function prospeoRead(status: number, json: unknown): FinderRead {
  if (status === 429) return { ok: false, reason: "rate" };
  const j = obj(json);
  const code = str(j.error_code);
  if (code === "NO_MATCH") return { ok: true, hit: null };
  if (code === "INSUFFICIENT_CREDITS") return { ok: false, reason: "quota" };
  if (code === "INVALID_API_KEY" || status === 401 || status === 403) return { ok: false, reason: "key" };
  if (status !== 200 || yes(j.error)) return { ok: false, reason: "failed" };
  const email = obj(obj(j.person).email);
  // A masked address ("jo.*****@acme.com") is not an address.
  return { ok: true, hit: str(email.status) === "VERIFIED" ? hit(email.email, "valid") : null };
}

/** Hunter, GET /v2/email-finder. No address is a 200 with a null email. Out
 *  of credits is 429; too fast is 403. */
export function hunterRead(status: number, json: unknown): FinderRead {
  if (status === 429) return { ok: false, reason: "quota" };
  if (status === 403) return { ok: false, reason: "rate" };
  if (status === 401) return { ok: false, reason: "key" };
  // A domain with no mail server, or a person who asked Hunter to forget them.
  if (status === 400 || status === 404 || status === 451) return { ok: true, hit: null };
  if (status !== 200) return { ok: false, reason: "failed" };
  const data = obj(obj(json).data);
  const said = str(obj(data.verification).status);
  const check: Check = said === "valid" ? "valid" : said === "accept_all" || yes(data.accept_all) ? "catchAll" : "unknown";
  const sources = Array.isArray(data.sources) ? data.sources : [];
  const seen = sources.map((s) => str(obj(s).uri)).find((u) => /^https?:\/\//i.test(u)) ?? null;
  return { ok: true, hit: hit(data.email, check, seen) };
}

/** GetProspect, POST /v2/email/find. It only ever hands back an address it
 *  has confirmed; anything else is "not_found", free. */
export function getprospectRead(status: number, json: unknown): FinderRead {
  if (status === 402) return { ok: false, reason: "quota" };
  if (status === 429) return { ok: false, reason: "rate" };
  if (status === 401) return { ok: false, reason: "key" };
  if (status !== 200) return { ok: false, reason: "failed" };
  const data = obj(obj(json).data);
  return { ok: true, hit: str(data.status) === "valid" ? hit(data.email, "valid") : null };
}

export const FINDER_READS: Record<FinderId, (status: number, json: unknown) => FinderRead> = {
  datagma: datagmaRead,
  prospeo: prospeoRead,
  hunter: hunterRead,
  getprospect: getprospectRead,
};

/** What a finder is asked, as one line: the key a lookup is saved under, so
 *  the same question is never put to the same finder twice. */
export const finderSubject = (name: string, domain: string): string => `${name.toLowerCase().replace(/\s+/g, " ").trim()} @${domain.toLowerCase()}`;

/** First and last name, the way the finders want them. */
export function nameParts(name: string): { first: string; last: string; full: string } | null {
  const words = nameWords(name);
  if (words.length < 2) return null;
  return { first: words[0], last: words[words.length - 1], full: `${words[0]} ${words[words.length - 1]}` };
}

// ---------------------------------------------------------------------------
// The mailbox check
// ---------------------------------------------------------------------------

export type CheckRead = { ok: true; check: Check; charged: boolean } | { ok: false; reason: Refusal };

/** QuickEmailVerification, GET /v1/verify. "valid" on a server that accepts
 *  everything proves nothing, so that is its own answer. An "unknown" result
 *  is not charged. */
export function qevRead(status: number, json: unknown): CheckRead {
  if (status === 402) return { ok: false, reason: "quota" };
  if (status === 429) return { ok: false, reason: "rate" };
  if (status === 401 || status === 403) return { ok: false, reason: "key" };
  if (status !== 200) return { ok: false, reason: "failed" };
  const j = obj(json);
  const result = str(j.result);
  if (result === "invalid") return { ok: true, check: "invalid", charged: true };
  if (result === "valid") return { ok: true, check: yes(j.accept_all) ? "catchAll" : "valid", charged: true };
  if (result === "unknown") return { ok: true, check: "unknown", charged: false };
  return { ok: false, reason: "failed" };
}

// ---------------------------------------------------------------------------
// Freight: the company's own federal filing
// ---------------------------------------------------------------------------

export const REGISTRY = {
  id: "fmcsa",
  name: "FMCSA Company Census File",
  resource: "https://data.transportation.gov/resource/az4n-8mr2.json",
  fields: "legal_name,dba_name,dot_number,docket1prefix,docket1,status_code,company_officer_1,company_officer_2,email_address,mcs150_date,phy_city,phy_state",
} as const;

/** The USDOT number a freight company prints on its own site. */
export const usdotIn = (text: string): string | null => /\b(?:US\s?)?DOT\s*(?:number|num\.?|no\.?)?\s*[:#]?\s*#?\s*(\d{5,8})\b/i.exec(text)?.[1] ?? null;
/** Its MC (broker authority) number. */
export const mcIn = (text: string): string | null => /\bMC\s*(?:[Nn]umber|[Nn]um\.?|[Nn]o\.?)?\s*[-:#]?\s*#?\s*(\d{5,7})\b/.exec(text)?.[1] ?? null;

export interface RegistryAsk {
  /** The key the lookup is saved under. */
  subject: string;
  /** The query, as the dataset's own parameters. */
  params: Record<string, string>;
  /** True when the number came off their own site. */
  byNumber: boolean;
}

/** How to look a company up: by the number on its own site when there is one,
 *  else by name within its state. Null when there is neither. */
export function registryAsk(c: { name: string; state: string | null; usdot: string | null; mc: string | null }): RegistryAsk | null {
  const base = { $select: REGISTRY.fields, $limit: "10" };
  if (c.usdot) return { subject: `dot:${c.usdot}`, params: { ...base, dot_number: c.usdot }, byNumber: true };
  if (c.mc) return { subject: `mc:${c.mc}`, params: { ...base, docket1prefix: "MC", docket1: c.mc }, byNumber: true };
  const name = plainName(c.name).toUpperCase().replace(/'/g, "''").replace(/[%_]/g, " ").trim();
  if (!c.state || name.length < 4) return null;
  return {
    subject: `name:${name.toLowerCase()}|${c.state}`,
    params: { ...base, $where: `(upper(legal_name) like '${name}%' OR upper(dba_name) like '${name}%') AND phy_state='${c.state}' AND status_code='A'` },
    byNumber: false,
  };
}

export interface RegistryRecord {
  dot: string;
  /** The name it is filed under. */
  name: string;
  email: string | null;
  /** "Name and title", as filed. */
  officers: string[];
  /** The state or province it is filed from. */
  state: string | null;
  /** The date of the form that last updated the record, YYYY-MM-DD when it
   *  can be read. The address is only as fresh as this. */
  filed: string | null;
  /** The record itself. */
  url: string;
}

function filedOn(raw: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const packed = /^(\d{4})(\d{2})(\d{2})$/.exec(raw);
  if (packed) return `${packed[1]}-${packed[2]}-${packed[3]}`;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(raw);
  if (us) return `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  return raw || null;
}

/** The company's record among the rows the registry sent back, or null. A
 *  number from their own site has to bring back their name or their city; a
 *  name has to be theirs exactly (bar "Inc" and the like), in their state. Of several, the one with an address
 *  on it, then the most recently filed. */
export function registryPick(rows: unknown, c: { name: string; city: string | null; state: string | null }, byNumber: boolean): RegistryRecord | null {
  const key = nameKey(plainName(c.name));
  const mine = (Array.isArray(rows) ? rows : []).map(obj).filter((r) => {
    const filedAs = [str(r.legal_name), str(r.dba_name)].filter(Boolean).map((n) => nameKey(n));
    const named = key.length >= 4 && filedAs.some((k) => (byNumber ? k.startsWith(key) : k === key));
    const there = Boolean(c.state) && str(r.phy_state).toUpperCase() === c.state && (!c.city || str(r.phy_city).toUpperCase() === c.city.toUpperCase());
    return str(r.dot_number) !== "" && (byNumber ? named || there : named && str(r.phy_state).toUpperCase() === c.state);
  });
  const records = mine.map((r): RegistryRecord => {
    const email = str(r.email_address).toLowerCase();
    const dot = str(r.dot_number);
    return {
      dot,
      name: str(r.dba_name) || str(r.legal_name),
      email: plausibleEmail(email) ? email : null,
      officers: [str(r.company_officer_1), str(r.company_officer_2)].filter(Boolean),
      state: str(r.phy_state).toUpperCase() || null,
      filed: filedOn(str(r.mcs150_date)),
      url: `${REGISTRY.resource}?dot_number=${dot}`,
    };
  });
  records.sort((a, b) => Number(Boolean(b.email)) - Number(Boolean(a.email)) || b.officers.length - a.officers.length || (b.filed ?? "").localeCompare(a.filed ?? ""));
  return records[0] ?? null;
}

const LEADS = "chief executive officer|c\\.?e\\.?o\\.?|president|owner|co-?founder|founder|managing member|managing partner|principal";
const OFFICER = new RegExp(`^(.{4,50}?)[\\s,;:/-]+((?:${LEADS})(?:\\s*(?:/|&|and|,)\\s*(?:${LEADS}))*)\\.?$`, "i");
const TITLES: Record<string, string> = { "chief executive officer": "CEO", ceo: "CEO", president: "President", owner: "Owner", founder: "Founder", cofounder: "Co-founder", "managing member": "Managing Member", "managing partner": "Managing Partner", principal: "Principal" };
const proper = (s: string): string => s.toLowerCase().replace(/(^|[\s'’-])([a-z])/g, (_m, a: string, b: string) => `${a}${b.toUpperCase()}`);

const ITS_TITLE = /[\s,;:/-]+(chief|c\.?[efo]\.?o|president|owner|co-?founder|founder|managing|general|principal|vice|v\.?p|member|manager|director|secretary|treasurer|partner|assistant|asst|operations|officer)\b.*$/i;
/** Everyone the filing names, without their titles. */
export const officerNames = (officers: readonly string[]): string[] => officers.map((line) => proper(line.replace(/\s+/g, " ").trim().replace(ITS_TITLE, ""))).filter((name) => isLikelyPersonName(name));

/** The officer on the filing who runs the company, when the filing gives a
 *  title that says so. A name with no title, or with any other title, is not
 *  taken as the decision maker. */
export function officerLeader(officers: readonly string[], url: string): Person | null {
  for (const line of officers) {
    const m = OFFICER.exec(line.replace(/\s+/g, " ").trim());
    if (!m || /\b(vice|v\.?p\.?|assistant|asst)\.?$/i.test(m[1].trim())) continue;
    const name = proper(m[1].replace(/[,;:/-]+$/, "").trim());
    if (!isLikelyPersonName(name)) continue;
    const title = m[2]
      .split(/\s*(?:\/|&|\band\b|,)\s*/i)
      .map((t) => TITLES[t.toLowerCase().replace(/[.-]/g, "")] ?? proper(t))
      .join(" and ");
    return { name, title, url };
  }
  return null;
}
