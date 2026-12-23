// Broker, the free email sources — SERVER ONLY. The one file that talks to
// the email finders, the mailbox checker and the freight registry. Each key
// is read from the environment here and goes nowhere but its own service.
//
// A service with no key is simply off: nothing is sent to it. Nothing here
// retries; broker-io.ts saves every answer so no question is asked twice.

import { CHECKER, FINDERS, type FinderId } from "@/lib/broker";
import { REGISTRY, type RegistryAsk } from "@/lib/broker-email";

const keyOf = (env: string): string | null => process.env[env]?.trim() || null;

/** True when the service has a key. */
export const serviceOn = (env: string): boolean => keyOf(env) !== null;

/** The ids of the finders and the checker that have a key. */
export const servicesOn = (): string[] => [...FINDERS, CHECKER].filter((s) => serviceOn(s.env)).map((s) => s.id);

/** What a service sent back: the status code and the JSON body, exactly. */
export interface Answer {
  status: number;
  body: unknown;
}

async function send(url: string, init: RequestInit, ms: number): Promise<Answer | null> {
  try {
    const res = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(ms) });
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch {
    return null;
  }
}

/** The longest each finder is waited on. GetProspect searches live and can be
 *  slow; a search it finishes after we stop waiting is free to ask again. */
export const FINDER_MS: Record<FinderId, number> = { datagma: 15_000, prospeo: 15_000, hunter: 15_000, getprospect: 25_000 };
export const CHECK_MS = 20_000;

/** One finder, asked for one person at one company. Null when it has no key,
 *  or didn't answer in time. */
export async function askFinder(id: FinderId, who: { first: string; last: string; full: string }, domain: string): Promise<Answer | null> {
  const key = keyOf(FINDERS.find((f) => f.id === id)?.env ?? "");
  if (!key) return null;
  const ms = FINDER_MS[id];
  const q = (params: Record<string, string>): string => new URLSearchParams(params).toString();
  switch (id) {
    case "datagma":
      // Datagma takes its key in the address; it has no header form.
      return send(`https://gateway.datagma.net/api/ingress/v8/findEmail?${q({ apiId: key, fullName: who.full, company: domain })}`, {}, ms);
    case "prospeo":
      return send(
        "https://api.prospeo.io/enrich-person",
        { method: "POST", headers: { "X-KEY": key, "Content-Type": "application/json" }, body: JSON.stringify({ only_verified_email: true, data: { first_name: who.first, last_name: who.last, company_website: domain } }) },
        ms
      );
    case "hunter":
      // Only an address Hunter could verify, or one on a server that accepts
      // everything: an "unknown" one would cost a credit and prove nothing.
      return send(`https://api.hunter.io/v2/email-finder?${q({ domain, first_name: who.first, last_name: who.last, verification_status: "valid,accept_all" })}`, { headers: { "X-API-KEY": key } }, ms);
    case "getprospect":
      return send(
        "https://api.getprospect.com/v2/email/find",
        { method: "POST", headers: { "x-api-key": key, "Content-Type": "application/json" }, body: JSON.stringify({ data: { first_name: who.first, last_name: who.last, domain } }) },
        ms
      );
  }
}

/** Does this mailbox exist? Null when the checker has no key or didn't answer. */
export async function checkMailbox(email: string): Promise<Answer | null> {
  const key = keyOf(CHECKER.env);
  if (!key) return null;
  return send(`https://api.quickemailverification.com/v1/verify?${new URLSearchParams({ email, apikey: key }).toString()}`, {}, CHECK_MS);
}

/** The freight registry: public, free, no key. An app token is optional and
 *  only lifts the shared limit on requests that carry none. */
export async function askRegistry(ask: RegistryAsk): Promise<Answer | null> {
  const token = keyOf("SOCRATA_APP_TOKEN");
  return send(`${REGISTRY.resource}?${new URLSearchParams(ask.params).toString()}`, token ? { headers: { "X-App-Token": token } } : {}, 12_000);
}
