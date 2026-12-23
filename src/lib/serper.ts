// Google search — SERVER ONLY. The one door for every tool that searches:
// LinkedIn leads, Instagram partners and Broker. The Cold Call owner lookup
// stays on Firecrawl.
//
// SerpApi first (SERPAPI_API_KEY): its free plan is 250 searches a month and
// it refills. When the month is used up, or SerpApi can't answer, the same
// search goes to Serper (SERPER_API_KEY), whose free credits are a one-time
// allowance that never refills. With only one key set, that one is used.
//
// Serper's free plan refuses LinkedIn searches that ask for more than 10
// results at once ("Query pattern not allowed"), so both read a page of 10 at
// a time: one search, one credit.

import type { WebSearch } from "@/lib/firecrawl";
import type { SearchResult } from "@/lib/linkedin-leads";

const SERPAPI_URL = "https://serpapi.com/search.json";
const SERPER_URL = "https://google.serper.dev/search";
const PER_PAGE = 10;
/** For all pages together. Under the step route's 60s, so a slow search still
 *  gets an answer out. */
const TIMEOUT_MS = 40_000;
/** How long to leave SerpApi alone once it says the month is used up. */
const SERPAPI_REST_MS = 60 * 60 * 1000;

type Failure = Extract<WebSearch, { ok: false }>;
export type SerperSearch = { ok: true; results: SearchResult[] } | Failure;

let serpapiRestsUntil = 0;

/** Google sometimes hands back its own redirect (google.com/goto) in place of
 *  the result's address. When the address it displays is whole (the site,
 *  then each part of the path after a "›"), that is the address. A shortened
 *  one ("…") is left alone: nothing is guessed. */
export function shownAddress(link: string, shown: string | undefined): string {
  if (!/^https:\/\/www\.google\.com\/goto\?/.test(link) || !shown) return link;
  const parts = shown.split("›").map((p) => p.trim());
  const whole = /^https?:\/\/[a-z0-9.-]+$/i.test(parts[0]) && parts.every((p) => p && !/\.\.\.|…|\s/.test(p));
  return whole ? parts.join("/") : link;
}

/** One page from SerpApi. "used" means this month's free searches are gone. */
async function serpapiPage(apiKey: string, q: string, page: number, signal: AbortSignal): Promise<SerperSearch | "used"> {
  try {
    const url = new URL(SERPAPI_URL);
    url.search = new URLSearchParams({ engine: "google", q, api_key: apiKey, num: String(PER_PAGE), start: String((page - 1) * PER_PAGE) }).toString();
    const res = await fetch(url, { signal, cache: "no-store" });
    const data = (await res.json().catch(() => null)) as {
      error?: string;
      organic_results?: { link?: string; displayed_link?: string; title?: string; snippet?: string; rich_snippet?: { top?: { extensions?: unknown } } }[];
    } | null;
    if (res.status === 429) return /run out|out of searches/i.test(data?.error ?? "") ? "used" : { ok: false, reason: "rate" };
    if (!res.ok || !data) return { ok: false, reason: "failed" };
    // No results comes back as a 200 that carries an error line. It's an answer.
    return {
      ok: true,
      results: (data.organic_results ?? []).map((r) => {
        const parts = r.rich_snippet?.top?.extensions;
        const subtitle = Array.isArray(parts) ? parts.filter((p): p is string => typeof p === "string").join(" · ") : "";
        return { url: shownAddress(r.link ?? "", r.displayed_link), title: r.title ?? "", description: r.snippet ?? "", ...(subtitle ? { subtitle } : {}) };
      }),
    };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

async function serperPage(apiKey: string, q: string, page: number, signal: AbortSignal): Promise<SerperSearch> {
  try {
    const res = await fetch(SERPER_URL, {
      method: "POST",
      signal,
      cache: "no-store",
      headers: { "Content-Type": "application/json", "X-API-KEY": apiKey },
      body: JSON.stringify(page > 1 ? { q, page } : { q }),
    });
    if (res.status === 429) {
      const wait = Number(res.headers.get("retry-after"));
      return { ok: false, reason: "rate", retryAfterMs: Number.isFinite(wait) && wait > 0 ? wait * 1000 : undefined };
    }
    const data = (await res.json().catch(() => null)) as {
      message?: string;
      organic?: { link?: string; displayedLink?: string; title?: string; snippet?: string; subtitle?: string }[];
    } | null;
    if (!res.ok) {
      // Out of credits comes back as a plain 400 that says so.
      const credits = res.status === 402 || /credit/i.test(data?.message ?? "");
      return { ok: false, reason: credits ? "credits" : "failed" };
    }
    if (!data) return { ok: false, reason: "failed" };
    return {
      ok: true,
      results: (data.organic ?? []).map((r) => ({
        url: shownAddress(r.link ?? "", r.displayedLink),
        title: r.title ?? "",
        description: r.snippet ?? "",
        ...(r.subtitle ? { subtitle: r.subtitle } : {}),
      })),
    };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/** One page: SerpApi while it has searches left this month, then Serper. */
async function onePage(keys: { serpapi?: string; serper?: string }, q: string, page: number, signal: AbortSignal): Promise<SerperSearch> {
  let first: SerperSearch | null = null;
  if (keys.serpapi && Date.now() >= serpapiRestsUntil) {
    const r = await serpapiPage(keys.serpapi, q, page, signal);
    if (r === "used") {
      serpapiRestsUntil = Date.now() + SERPAPI_REST_MS;
      first = { ok: false, reason: "credits" };
    } else if (r.ok) return r;
    else first = r;
  }
  if (keys.serper) return serperPage(keys.serper, q, page, signal);
  return first ?? { ok: false, reason: "credits" };
}

/** One Google search, up to `limit` results, starting at `fromPage`. Google
 *  operators such as site: work. If a later page fails, the pages already
 *  paid for are still returned. */
export async function searchWeb(query: string, limit: number, fromPage = 1): Promise<SerperSearch> {
  const keys = { serpapi: process.env.SERPAPI_API_KEY?.trim() || undefined, serper: process.env.SERPER_API_KEY?.trim() || undefined };
  if ((!keys.serpapi && !keys.serper) || !query.trim()) return { ok: false, reason: "unconfigured" };
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const results: SearchResult[] = [];
  for (let page = fromPage; (page - fromPage) * PER_PAGE < limit; page++) {
    const r = await onePage(keys, query, page, signal);
    if (!r.ok) return results.length ? { ok: true, results } : r;
    if (!r.results.length) break;
    results.push(...r.results);
  }
  return { ok: true, results: results.slice(0, limit) };
}

/** For the checks only: forget that SerpApi said it was used up. */
export const forgetSerpapiRest = (): void => {
  serpapiRestsUntil = 0;
};

/** Either key is enough to search. */
export const searchReady = (): boolean => Boolean(process.env.SERPAPI_API_KEY?.trim() || process.env.SERPER_API_KEY?.trim());
