// Outscraper — the thin API client the Lead generator runs through.
//
// SERVER ONLY: it reads OUTSCRAPER_API_KEY and sends it as a header, so no
// client component may import this file, directly or through another module
// (scripts/verify-lead-generator.ts scans for both). The decisions — what to
// search, what to enrich, what it costs — live in lead-gen.ts; this file only
// starts a task and reads one back.
//
// Every paid call is ASYNC: the request returns 202 { status: "Pending", id,
// results_location } at once and the task runs on Outscraper's side. The step
// route never waits on it — the card polls, and each poll reads a task once.
// A finished task's result is kept by Outscraper for only 2 HOURS, which is why
// lead-gen.ts stores it the moment a poll sees it finish.
//
// Parameter names are the documented ones (official SDKs + MCP server):
// organizationsPerQueryLimit / skipPlaces for Maps, a repeated `query` per item.

const BASE = "https://api.app.outscraper.com";

/** Hosts a task may be read back from — results_location comes back on either.
 *  A URL is only ever fetched WITH the key when it is https on one of these. */
const TASK_HOSTS = new Set(["api.app.outscraper.com", "api.outscraper.cloud"]);

export function isOutscraperTaskUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && TASK_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

export interface OutscraperTask {
  id: string;
  /** Where the result is read from (results_location, as returned). */
  url: string;
}

export interface OutscraperTaskResult {
  /** "Pending" = ask again; "Success" carries data; anything else failed. */
  status: string;
  data: unknown;
}

export function outscraperConfigured(): boolean {
  return !!process.env.OUTSCRAPER_API_KEY;
}

function apiKey(): string {
  const key = process.env.OUTSCRAPER_API_KEY;
  if (!key) throw new Error("OUTSCRAPER_API_KEY not configured");
  return key;
}

/** Per request — a step reads and starts tasks in parallel, so this bounds it. */
const TIMEOUT_MS = 10_000;

async function get(url: string): Promise<Response> {
  return fetch(url, {
    headers: { "X-API-KEY": apiKey() },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

async function startTask(path: string, queries: string[], extra: Record<string, string>): Promise<OutscraperTask> {
  if (queries.length === 0 || queries.length > 250) throw new Error(`Outscraper ${path}: ${queries.length} queries (1-250 allowed)`);
  const params = new URLSearchParams(extra);
  for (const q of queries) params.append("query", q);
  params.set("async", "true");
  const res = await get(`${BASE}${path}?${params}`);
  const body = (await res.json().catch(() => null)) as { id?: unknown; results_location?: unknown; errorMessage?: unknown } | null;
  if (!res.ok || typeof body?.id !== "string") {
    const why = typeof body?.errorMessage === "string" ? `: ${body.errorMessage}` : "";
    throw new Error(`Outscraper ${path} refused the task (HTTP ${res.status})${why}`);
  }
  const loc = typeof body.results_location === "string" ? body.results_location : "";
  return { id: body.id, url: isOutscraperTaskUrl(loc) ? loc : `${BASE}/requests/${encodeURIComponent(body.id)}` };
}

/** Google Maps search: one page (20 places at `skip`) per query. All queries
 *  in one request share skipPlaces and region. dropDuplicates stays OFF: each
 *  query's own record count is how a page is known to be the last one, and a
 *  duplicate dropped across queries would make a full page look short. */
export function startMapsSearch(queries: string[], skip: number, region: "CA" | "US"): Promise<OutscraperTask> {
  return startTask("/maps/search-v3", queries, {
    organizationsPerQueryLimit: "20",
    skipPlaces: String(skip),
    language: "en",
    region,
    dropDuplicates: "false",
  });
}

/** Phone Enricher on E.164 numbers → [{ query, carrier_type, carrier_name }]. */
export function startPhonesEnricher(phones: string[]): Promise<OutscraperTask> {
  return startTask("/phones-enricher", phones, {});
}

/** Emails & Contacts by domain → [{ query, domain, emails, contacts, socials … }]. */
export function startLeadsAndContacts(domains: string[]): Promise<OutscraperTask> {
  return startTask("/leads-and-contacts", domains, {
    preferred_contacts: "decision makers",
    contacts_per_company: "3",
    emails_per_contact: "1",
  });
}

/** Email validator → [{ query, status, status_details }]; "RECEIVING" = deliverable. */
export function startEmailValidator(emails: string[]): Promise<OutscraperTask> {
  return startTask("/email-validator", emails, {});
}

/** Read a task once. A 5xx or a network error reads as still Pending (the
 *  run's own deadline bounds it); a 4xx — a bad key, an empty balance, a
 *  result that expired — is a failed task. */
export async function fetchTask(url: string): Promise<OutscraperTaskResult> {
  if (!isOutscraperTaskUrl(url)) return { status: "Rejected: not an Outscraper task URL", data: null };
  let res: Response;
  try {
    res = await get(url);
  } catch {
    return { status: "Pending", data: null };
  }
  if (res.status >= 500) return { status: "Pending", data: null };
  const body = (await res.json().catch(() => null)) as { status?: unknown; data?: unknown } | null;
  if (!res.ok) return { status: `HTTP ${res.status}`, data: null };
  return { status: typeof body?.status === "string" ? body.status : "Malformed response", data: body?.data ?? null };
}

/** The account balance in USD (free to read). */
export async function fetchBalance(): Promise<number> {
  const res = await get(`${BASE}/profile/balance`);
  const body = (await res.json().catch(() => null)) as { balance?: unknown } | null;
  if (!res.ok || typeof body?.balance !== "number" || !Number.isFinite(body.balance)) {
    throw new Error(`Could not read the Outscraper balance (HTTP ${res.status})`);
  }
  return body.balance;
}
