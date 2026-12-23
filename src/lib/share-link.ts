// The client offer's share link — one place that decides what is shareable.
//
// THE BUG THIS EXISTS TO STOP. The link used to be built from APP_URL, which
// falls back to http://localhost:3000. Copied on the operator's machine it looks
// perfectly correct; pasted into a client's inbox it is dead, and nothing
// anywhere reports an error. The failure surfaces days later, on the client's
// side, as silence.
//
// So an unconfigured host is not papered over with a fallback: offerShareUrl
// returns null, and every caller has to say what is missing. Two callers today —
// the Library card and the calculator's copy button — and they must never
// disagree about whether a link can be handed out. (On localhost the base is now
// the live site, which reads the same database, so the copied link works.)
//
// The agreement link is decided here too, for the same reason: the offer page
// and the pre-send check both call resolveAgreementUrl, so the button a client
// sees and the warning the operator sees can never disagree.

import {
  AGREEMENT_URL,
  DEMO_PATH,
  OFFER_MODE,
  PAYMENT_URLS,
  PAYMENT_URL_ENV_VARS,
  PAY_NOW_CAD,
  PUBLIC_BASE_URL,
  PUBLIC_URL_ENV_VAR,
  type OfferMode,
} from "@/lib/constants";

/** Relative path to the offer. Always valid — opening it locally is fine. */
export function offerPath(publicId: string): string {
  return `/p/${publicId}`;
}

/** The absolute URL to give a client, or null when no public host is set. */
export function offerShareUrl(publicId: string): string | null {
  return PUBLIC_BASE_URL ? `${PUBLIC_BASE_URL}${offerPath(publicId)}` : null;
}

/** The demo's address for a client — one demo, the same for everyone. */
export function demoShareUrl(): string | null {
  return PUBLIC_BASE_URL ? `${PUBLIC_BASE_URL}${DEMO_PATH}` : null;
}

/** What to tell the operator when there is no shareable URL. Names the variable
 *  rather than saying "not configured", because the next thing he needs is the
 *  string to type, not a diagnosis. */
export const SHARE_URL_UNSET = `Set ${PUBLIC_URL_ENV_VAR} in .env to copy a client link`;

/** The pre-send line for a client whose offer would have no agreement button. */
export const AGREEMENT_UNSET =
  "No agreement link yet, so the offer page has no “Sign the agreement” button.";
/** …and for one with no payment button. Names the offer that is on and the
 *  variable its link goes in, so the next thing to do is on the line. */
export function paymentUnset(mode: OfferMode = OFFER_MODE): string {
  const amount = PAY_NOW_CAD[mode].toLocaleString("en-CA");
  return "No payment link for the " + mode + " offer yet (" + PAYMENT_URL_ENV_VARS[mode] + "), so the offer page has no “Pay $" + amount + " CAD” button.";
}
export const PAYMENT_UNSET = paymentUnset();
export const AGREEMENT_URL_INVALID =
  "Agreement link must be a full https:// address — or leave it blank to use the default agreement.";

/** A per-client agreement link, as typed or as stored. The ONE test of what is
 *  usable: the intake route rejects anything else on the way in, and
 *  resolveAgreementUrl ignores anything else on the way out, so a bad value
 *  (written by hand, or before this check existed) never becomes a client's
 *  href. Blank, whitespace and null are "none" → null, never "". */
export function parseAgreementUrl(raw: unknown): { ok: true; url: string | null } | { ok: false } {
  if (raw === null || raw === undefined) return { ok: true, url: null };
  if (typeof raw !== "string") return { ok: false };
  const url = raw.trim();
  if (!url) return { ok: true, url: null };
  // new URL() strips control characters that trim() keeps, so without this the
  // value validated would not be the value stored (and NUL 500s in Postgres).
  if (/[\u0000-\u001F\u007F]/.test(url)) return { ok: false };
  if (!/^https:\/\//i.test(url)) return { ok: false };
  try {
    return new URL(url).hostname ? { ok: true, url } : { ok: false };
  } catch {
    return { ok: false };
  }
}

/** The agreement href for one client: his own valid https link, else the env
 *  default, else undefined — and undefined means the page hides the button. */
export function resolveAgreementUrl(own: string | null | undefined): string | undefined {
  const mine = parseAgreementUrl(own);
  return (mine.ok && mine.url) || AGREEMENT_URL;
}

/**
 * THE PRE-SEND CHECK — what is wrong with the offer before a client sees it,
 * for our eyes only.
 *
 * The client page FAILS CLOSED: an unset agreement or payment link is simply not
 * there. It used to render a red "LINK NOT SET" box naming the variable, which
 * was visible to exactly one person it should never reach — the client, and on
 * the page where he decides whether to sign. So the page stays silent and the
 * warning moves here, onto the two screens only the operator sees: the Library
 * row the link is copied from, and the Zoom runner's Offer phase.
 *
 * PER CLIENT. `agreementUrl` is this business's own link (Business.agreementUrl);
 * the agreement line appears only when neither it nor the env default resolves.
 *
 * Empty array = ready to send.
 */
export function preSendProblems(agreementUrl: string | null | undefined, mode: OfferMode = OFFER_MODE): string[] {
  const out: string[] = [];
  if (!PUBLIC_BASE_URL) out.push(SHARE_URL_UNSET);
  if (!resolveAgreementUrl(agreementUrl)) out.push(AGREEMENT_UNSET);
  // The link for the offer that is on: founding or standard.
  if (!PAYMENT_URLS[mode]) out.push(paymentUnset(mode));
  return out;
}
