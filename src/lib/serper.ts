// Google search through Serper — SERVER ONLY. Used for LinkedIn leads; the
// Cold Call owner lookup stays on Firecrawl.
//
// Serper's free credits are a one-time allowance. They don't refill. The free
// plan refuses LinkedIn searches that ask for more than 10 results at once
// ("Query pattern not allowed"), so this reads a page of 10 at a time, 1 credit
// each.

import type { WebSearch } from "@/lib/firecrawl";
import type { SearchResult } from "@/lib/linkedin-leads";

const SERPER_URL = "https://google.serper.dev/search";
const PER_PAGE = 10;
/** For all pages together. Under the step route's 60s, so a slow search still
 *  gets an answer out. */
const TIMEOUT_MS = 40_000;

type Failure = Extract<WebSearch, { ok: false }>;
export type SerperSearch = { ok: true; results: SearchResult[] } | Failure;

async function onePage(apiKey: string, q: string, page: number, signal: AbortSignal): Promise<SerperSearch> {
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
      organic?: { link?: string; title?: string; snippet?: string; subtitle?: string }[];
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
        url: r.link ?? "",
        title: r.title ?? "",
        description: r.snippet ?? "",
        ...(r.subtitle ? { subtitle: r.subtitle } : {}),
      })),
    };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/** One Google search, up to `limit` results. Google operators such as site:
 *  work. If a later page fails, the pages already paid for are still returned. */
export async function searchWeb(query: string, limit: number): Promise<SerperSearch> {
  const apiKey = process.env.SERPER_API_KEY?.trim();
  if (!apiKey || !query.trim()) return { ok: false, reason: "unconfigured" };
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const results: SearchResult[] = [];
  for (let page = 1; (page - 1) * PER_PAGE < limit; page++) {
    const r = await onePage(apiKey, query, page, signal);
    if (!r.ok) return results.length ? { ok: true, results } : r;
    if (!r.results.length) break;
    results.push(...r.results);
  }
  return { ok: true, results: results.slice(0, limit) };
}
