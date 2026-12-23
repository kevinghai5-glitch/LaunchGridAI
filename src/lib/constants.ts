export const DEAL_STAGES = [
  { key: "SAVED", label: "Saved", color: "bg-slate-500" },
  { key: "SYSTEMS_GENERATED", label: "Systems Generated", color: "bg-blue-500" },
  { key: "PROPOSAL_SENT", label: "Proposal Sent", color: "bg-yellow-500" },
  { key: "FOLLOW_UP", label: "Follow-Up", color: "bg-orange-500" },
  { key: "WON", label: "Won", color: "bg-green-500" },
  { key: "LOST", label: "Lost", color: "bg-red-500" },
] as const;

export type DealStage = (typeof DEAL_STAGES)[number]["key"];

export const PROPOSAL_STATUSES = [
  { key: "DRAFT", label: "Draft", color: "bg-slate-500" },
  { key: "SENT", label: "Sent", color: "bg-blue-500" },
  { key: "VIEWED", label: "Viewed", color: "bg-yellow-500" },
  { key: "ACCEPTED", label: "Accepted", color: "bg-green-500" },
  { key: "REJECTED", label: "Rejected", color: "bg-red-500" },
] as const;

// ── WHERE THIS APP LIVES ────────────────────────────────────────────────────
// Two different questions, deliberately two different constants.
//
//   APP_URL          where the app is running RIGHT NOW. Falls back to
//                    localhost so a fresh clone boots without configuration.
//   PUBLIC_BASE_URL  where a link we hand to a CLIENT should point. The live
//                    site whenever APP_URL is this machine.
//
// They were one constant, and that is the bug. A share link built on
// http://localhost:3000 looks perfectly correct in the operator's browser and is
// dead the moment it reaches the client's inbox — the failure lands on the
// client, days later, with no error anywhere. So the dev fallback is no longer
// allowed to masquerade as a shareable address: every surface that copies a URL
// for someone else reads PUBLIC_BASE_URL, which is never this machine.
export const APP_URL =
  process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") || "http://localhost:3000";

/** APP_URL is still the local dev fallback (or points at this machine). */
export const APP_URL_IS_LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?$/i.test(
  APP_URL
);

/** The deployed app. Localhost reads the same database, so a client link copied
 *  while working locally points here and opens the same page. */
export const LIVE_URL = "https://reclaimed-outbound.vercel.app";

/** The base for any URL that leaves this machine. Never localhost. */
export const PUBLIC_BASE_URL: string | undefined = APP_URL_IS_LOCAL ? LIVE_URL : APP_URL;

/** What to set, quoted verbatim wherever we have to explain the absence. */
export const PUBLIC_URL_ENV_VAR = "NEXT_PUBLIC_APP_URL";

// APP_URL without the scheme — for anywhere we DISPLAY a link as a chrome-style
// address rather than linking to it (browser-frame previews). Derived so the
// shown string and the copied string can never drift apart.
export const APP_HOST = APP_URL.replace(/^https?:\/\//, "").replace(/\/+$/, "");

// The name we identify ourselves under to anyone outside the company. Every
// audit we run lands in the prospect's server logs, so the crawler has to say
// who is actually knocking — the internal repo name never leaves the repo.
export const BRAND_NAME = "ReclaimedHQ";

// User-Agent for the public-site scraper. The "+" URL points at our own app so
// an admin reading their access log can look us up. Built from the single
// configured APP_URL so there is never a second copy of the domain to drift.
export const CRAWLER_USER_AGENT = `Mozilla/5.0 (compatible; ${BRAND_NAME}Bot/1.0; +${APP_URL})`;

// Where the free teaser's single CTA sends a prospect to book the call.
// Undefined until it is configured: the teaser then renders the close as plain
// text (today's behaviour) rather than shipping a dead or wrong link.
export const BOOKING_URL = process.env.NEXT_PUBLIC_BOOKING_URL?.trim() || undefined;

// ── THE OFFER — one source of truth for the two prices ──────────────────────
// Both figures are CAD. They are ONE deal in TWO parts, and the split is the
// single most expensive thing to get wrong on a call:
//
//   SETUP_FEE_CAD        ONE-TIME. The four deliverables (D1–D4) plus the build
//                        we do for them — the GoHighLevel workflows, the CRM
//                        pipeline, the booking calendar and page, the
//                        lead-capture form, the dedicated phone number.
//   MONTHLY_RETAINER_CAD RETAINER. LeadGate qualifying every new lead, us
//                        running and tuning the live system, and the monthly
//                        report. LeadGate is NEVER part of the one-time build —
//                        it is the thing the monthly pays for.
//
// They live here rather than in the proposal builder so the operator's Workspace
// screen and the proposal it generates read from the same numbers and can never
// quote a client two different prices.
export const SETUP_FEE_CAD = 6500;
export const MONTHLY_RETAINER_CAD = 1000;

// What one signed client is worth across a first year. DERIVED, never typed by
// hand, so the headline on the Workspace screen cannot drift from the two
// figures above when a price changes.
export const FIRST_YEAR_VALUE_CAD = SETUP_FEE_CAD + MONTHLY_RETAINER_CAD * 12;

// ── THE OFFER MODE — founding now, standard later, one switch ───────────────
// NEXT_PUBLIC_OFFER_MODE is "founding" (the default, and what anything else
// falls back to) or "standard". Only the client offer page reads it:
//
//   founding  FOUNDING_FEE_CAD, one time. No monthly fee, and every dollar
//             back if they are not happy in the first 60 days of using it.
//   standard  SETUP_FEE_CAD one time, then MONTHLY_RETAINER_CAD a month from
//             go-live.
//
// The calculator, the scan and the CRM deal values are not touched by it: they
// keep reading SETUP_FEE_CAD and MONTHLY_RETAINER_CAD.
export type OfferMode = "founding" | "standard";
export const OFFER_MODE_ENV_VAR = "NEXT_PUBLIC_OFFER_MODE";
export const readOfferMode = (raw: string | undefined): OfferMode =>
  raw?.trim().toLowerCase() === "standard" ? "standard" : "founding";
export const OFFER_MODE: OfferMode = readOfferMode(process.env.NEXT_PUBLIC_OFFER_MODE);

export const FOUNDING_FEE_CAD = 1500;

// Who signs the offer, and the number under the signature (it dials when
// tapped). The owner's own wording for the offer page, 2026-12-23.
export const FOUNDER = { name: "Kevin Ghai", title: "Founder", phone: "905-483-7430", tel: "+19054837430" } as const;

// The signature on the offer is written in a handwriting face until a picture
// of the real one is added at public/brand/signature.png. When that file is
// added, set this to "/brand/signature.png" (verify:offer fails until the two
// agree).
export const SIGNATURE_IMAGE_PATH: string | null = null;
/** What the Pay button takes in each mode. Standard pays the build only. */
export const PAY_NOW_CAD: Record<OfferMode, number> = { founding: FOUNDING_FEE_CAD, standard: SETUP_FEE_CAD };

// ── THE TWO CLOSING LINKS ───────────────────────────────────────────────────
// The bottom of the client-facing offer page is two buttons: sign, then pay.
// Both are external — the agreement lives with the e-sign provider, the payment
// with Stripe — so this app stores no contract and touches no card.
//
// Undefined until configured, and the offer page FAILS CLOSED on an unset one:
// the button is simply not there — never a dead button, and never a placeholder
// naming the variable, because the only person who would read it is the client.
// The operator sees what is missing in the pre-send check (preSendProblems in
// src/lib/share-link.ts) on the Library row and the Zoom runner.
//
// ONE AGREEMENT FOR EVERY CLIENT (owner ruling, 2026-12-17): AGREEMENT_URL is
// it. The per-client override (Business.agreementUrl) still resolves first, but
// its box on the intake screen is hidden by PER_CLIENT_AGREEMENT below.
export const AGREEMENT_URL = process.env.NEXT_PUBLIC_AGREEMENT_URL?.trim() || undefined;
export const AGREEMENT_URL_ENV_VAR = "NEXT_PUBLIC_AGREEMENT_URL";

// TWO PAYMENT LINKS, ONE PER MODE, so a founding client can never be sent to
// the standard amount or the other way round. The single link this replaced
// (the old payment variable, with no mode in its name) is retired: nothing
// reads it.
export const PAYMENT_URLS: Record<OfferMode, string | undefined> = {
  founding: process.env.NEXT_PUBLIC_PAYMENT_URL_FOUNDING?.trim() || undefined,
  standard: process.env.NEXT_PUBLIC_PAYMENT_URL_STANDARD?.trim() || undefined,
};
export const PAYMENT_URL_ENV_VARS: Record<OfferMode, string> = {
  founding: "NEXT_PUBLIC_PAYMENT_URL_FOUNDING",
  standard: "NEXT_PUBLIC_PAYMENT_URL_STANDARD",
};
/** The link, and its variable, for the mode that is on. */
export const PAYMENT_URL = PAYMENT_URLS[OFFER_MODE];
export const PAYMENT_URL_ENV_VAR = PAYMENT_URL_ENV_VARS[OFFER_MODE];

/** Show the "agreement link for this client" box on the intake screen. Off: the
 *  agreement is the same for everyone. */
export const PER_CLIENT_AGREEMENT: boolean = false;

// ── WHAT A CLIENT GETS ──────────────────────────────────────────────────────
// Four things (owner ruling, 2026-12-17): the calculator, the demo, the offer
// page, and the full scope one-pager. The Library card lists exactly these —
// see src/components/businesses/ClientKit.tsx.

/** The demo, the same for every client. public/demo.html, rewritten in
 *  next.config. */
export const DEMO_PATH = "/demo";

/** The full scope one-pager. Not written yet: the card shows an empty slot until
 *  this has a path. */
export const SCOPE_PATH: string | undefined = undefined;

/** The generated documents (Diagnosis, Build Plan, Asset Pack), Studio, and every
 *  button that makes or opens one. HIDDEN, not removed: the code, the routes and
 *  every saved pack stay. Flip to true to bring all of it back. */
export const ASSET_PACKS_ENABLED: boolean = false;

/** The Outscraper lists (call leads, LinkedIn, email batches) on Outbound.
 *  HIDDEN, not removed: LinkedIn leads replaced them on that page. */
export const LEAD_LISTS_ENABLED: boolean = false;
