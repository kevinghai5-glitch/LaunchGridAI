// Best-effort public website scraper used to ground AI asset generation in the
// business's actual copy, services, and positioning. Never throws — on any
// failure (timeout, non-HTML, network error) it returns an empty string and the
// caller falls back to Places metadata only.

import { CRAWLER_USER_AGENT } from "@/lib/constants";

const MAX_CHARS = 6000;
const MAX_HTML_CHARS = 120000;

export interface WebsitePage {
  text: string;
  html: string;
  /** Where the request ended up after redirects. Only set when a page loaded. */
  finalUrl?: string;
}

// Fetch a page once and return both readable text (for the AI prompt) and a
// capped slice of raw HTML (for heuristic CTA/form/booking signal detection).
// Never throws — returns empty strings on any failure.
//
// `maxHtmlChars` is how much raw HTML is kept. The default suits the signal
// checks; Broker asks for the whole page, because a team section often sits
// past the first 120,000 characters.
export async function fetchWebsitePage(
  website: string | null | undefined,
  timeoutMs = 7000,
  maxHtmlChars = MAX_HTML_CHARS
): Promise<WebsitePage> {
  if (!website) return { text: "", html: "" };

  let url: string;
  try {
    url = new URL(website).toString();
  } catch {
    return { text: "", html: "" };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        // Browser-shaped so most sites return real markup, but honestly named:
        // this string is what the prospect's admin sees in their access log, so
        // it has to be the brand they'll hear from, not an internal codename.
        "User-Agent": CRAWLER_USER_AGENT,
        Accept: "text/html",
      },
    });
    clearTimeout(timeout);

    const contentType = res.headers.get("content-type") ?? "";
    if (!res.ok || !contentType.includes("text/html")) {
      return { text: "", html: "" };
    }

    const html = await res.text();
    return {
      text: extractReadableText(html).slice(0, MAX_CHARS),
      html: html.slice(0, maxHtmlChars),
      finalUrl: res.url || url,
    };
  } catch {
    return { text: "", html: "" };
  }
}

/** A site's own sitemap as text, or "" when it has none. Same honestly named
 *  User-Agent as fetchWebsitePage. Never throws. */
export async function fetchSitemap(url: string, timeoutMs = 5000, maxChars = 2_000_000): Promise<string> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "follow",
      headers: { "User-Agent": CRAWLER_USER_AGENT, Accept: "application/xml,text/xml,*/*" },
    });
    if (!res.ok || !/xml|text\/plain/i.test(res.headers.get("content-type") ?? "")) return "";
    return (await res.text()).slice(0, maxChars);
  } catch {
    return "";
  }
}

// Backwards-compatible helper: readable text only.
export async function fetchWebsiteText(
  website: string | null | undefined
): Promise<string> {
  const { text } = await fetchWebsitePage(website);
  return text;
}

function extractReadableText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
}
