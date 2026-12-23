// The offer, ASSEMBLED — not generated.
//
// This replaced the proposal generator. That route asked a model to write prose
// about a business, which meant the same client could be described two different
// ways on two different days and nothing could tell you which was true. Nothing
// here is written by a model. Every figure is read from the frozen calculator
// output, every build line is read from the catalogue, and the two prices come
// from constants. Run it twice, get the same page.
//
// THE FROZEN COMPUTATION IS NEVER RE-RUN. LeakAssessment.computed is the
// ComputedAssessment that was on screen when the operator saved it on the call.
// If the model in leak-calculator.ts changes tomorrow, this page still shows the
// client the numbers he was actually quoted. Recomputing here would silently
// requote a signed client, so this file imports the TYPES from the calculator
// and deliberately not `computeAssessment`.
//
// PURE. No Prisma, no fetch, no React.

import { WORKFLOWS, type WorkflowDemo } from "./workflow-catalogue";
import { DECIDABLE_WORKFLOWS, OFF_WHEN, readDecisions } from "./build-decisions";
import {
  FOUNDING_FEE_CAD,
  MONTHLY_RETAINER_CAD,
  OFFER_MODE,
  PAYMENT_URLS,
  PAY_NOW_CAD,
  SETUP_FEE_CAD,
  type OfferMode,
} from "./constants";
import { resolveAgreementUrl } from "./share-link";
// markCurrency, repairDerivation and shownLedger are the ONLY values imported
// from the calculator, and deliberately so: none of them re-prices anything.
// computeAssessment is absent on purpose (see the header) and
// scripts/verify-offer-page.ts D1 asserts its absence.
import { markCurrency, repairDerivation, shownLedger } from "./leak-calculator";
import type { ComputedAssessment, ComputedRow } from "./leak-calculator";
import { firstNameOf } from "./first-name";
import { displayCity } from "./utils";

/** One workflow, as the client reads it. */
export interface OfferBuildItem {
  id: string;
  name: string;
  blurb: string;
  /** The click-to-expand demo — on installed items only. A demo of something
   *  this client is not getting would be a pitch for work we are not doing. */
  demo?: WorkflowDemo;
  /** The single fact that took it out. Present ONLY on omitted items — an
   *  omission with no stated reason reads as something we forgot. */
  omittedBecause?: string;
}

/** A closing button. Only a CONFIGURED link exists at all: an unset one is not
 *  on the offer, so there is nothing for the page to render in its place. The
 *  operator hears about it from preSendProblems() in share-link.ts instead. */
export interface OfferLink {
  label: string;
  href: string;
}

export interface ClientOffer {
  /** `trade` is the lead record's own — the niche it was sourced under. */
  business: {
    name: string;
    trade: string | null;
    city: string | null;
    /** The owner's first name, for "Welcome, John." Null when none is on file. */
    ownerFirstName: string | null;
  };

  /** Both of their numbers were entered. Without them there are NO leak
   *  figures on the page at all — the rows show, unpriced, rather than a figure
   *  built on a number nobody gave us. */
  priced: boolean;
  /** Every area they answered came back covered. A real outcome, not a failure. */
  allClean: boolean;

  /** The rows with something leaking, in calculator order. Carrying money when
   *  `priced`; answers and consequences only when not. */
  leakRows: ComputedRow[];
  /** The areas that came back covered. Shown, because "we checked and you are
   *  fine here" is worth more than silence. */
  cleanRows: ComputedRow[];

  totalLow: number;
  totalHigh: number;
  annualLow: number;
  annualHigh: number;

  /** The method sentence, from the calculator the client watched. */
  derivation: string;
  overlapAppliedPct: number;
  capped: boolean;
  assumedCount: number;

  installed: OfferBuildItem[];
  omitted: OfferBuildItem[];
  /** installed.length — stated, because "12 of 15" is the wrong frame. */
  installedCount: number;

  /** Which offer the page makes: the founding one, or the standard one. */
  mode: OfferMode;
  /** Founding: the one payment. */
  foundingFeeCad: number;
  /** Standard: the one-time build, and the monthly from go-live. */
  setupFeeCad: number;
  monthlyRetainerCad: number;

  /** Present only when configured — see OfferLink. The payment link is the
   *  one for `mode`, and its label names the amount it takes. */
  agreement?: OfferLink;
  payment?: OfferLink;
}

/** Narrow the stored JSON back to a ComputedAssessment.
 *
 *  A row saved before a field existed is possible, so this checks the shape
 *  rather than trusting the cast. Returns null when the blob cannot be read —
 *  the caller then shows "run the calculator" rather than a page of zeroes,
 *  because a zero and an absence look identical to a client and mean opposite
 *  things. */
export function readComputed(stored: unknown): ComputedAssessment | null {
  if (!stored || typeof stored !== "object") return null;
  const c = stored as Partial<ComputedAssessment>;
  if (!Array.isArray(c.rows)) return null;
  if (typeof c.totalLow !== "number" || typeof c.totalHigh !== "number") return null;
  if (typeof c.derivation !== "string") return null;
  return c as ComputedAssessment;
}

export interface OfferSource {
  business: {
    name: string;
    industry: string | null;
    city: string | null;
    address?: string | null;
    /** Business.agreementUrl — this client's own agreement, over the env default. */
    agreementUrl: string | null;
    /** Business.ownerName — whose first name the offer is addressed to. */
    ownerName?: string | null;
  };
  /** LeakAssessment.computed — the frozen ComputedAssessment. */
  computed: unknown;
  /** Business.workflowToggles — the operator's five decisions. */
  workflowToggles: unknown;
}

export function buildClientOffer(src: OfferSource, mode: OfferMode = OFFER_MODE): ClientOffer | null {
  const computed = readComputed(src.computed);
  if (!computed) return null;
  const priced = computed.ready === true;

  // ── The money ─────────────────────────────────────────────────────────────
  // Split, never re-derived. `clean` is a tri-state on the row: a clean area has
  // no figure because there is nothing to price, which is NOT the same as a row
  // that was never answered (monthlyHigh === null on both, so the flag decides).
  //
  // shownLedger takes any row under the floor off the page AND out of the total,
  // which only ever touches an assessment frozen before the floor existed.
  const ledger = shownLedger(computed);
  const answered = ledger.rows.filter((r) => r.answerText !== null);
  const cleanRows = answered.filter((r) => r.clean);
  const leakRows = answered.filter((r) => !r.clean && (!priced || r.monthlyHigh !== null));
  const customRows = priced
    ? ledger.customRows.filter((r) => r.monthlyHigh !== null && r.label.trim().length > 0)
    : [];

  // ── The build ─────────────────────────────────────────────────────────────
  // Derived from the catalogue and the five decisions. The ten `every_build`
  // workflows are never in the omitted list, because there is no switch that can
  // remove them — asserted below rather than assumed.
  const decisions = readDecisions(src.workflowToggles);
  const installed: OfferBuildItem[] = [];
  const omitted: OfferBuildItem[] = [];

  for (const w of WORKFLOWS) {
    const isDecidable = DECIDABLE_WORKFLOWS.some((d) => d.id === w.id);
    const on = isDecidable ? decisions[w.id] !== false : true;
    if (on) {
      installed.push({ id: w.id, name: w.name, blurb: w.blurb, demo: w.demo });
    } else {
      omitted.push({
        id: w.id,
        name: w.name,
        blurb: w.blurb,
        // Always a reason. OFF_WHEN covers every decidable workflow (checked by
        // verify-intake-screen A5), so the fallback is unreachable — it exists so
        // a new workflow added without a reason still renders something honest.
        omittedBecause: OFF_WHEN[w.id] ?? "Not needed for this build",
      });
    }
  }

  // This client's own agreement, else the env default, else no button (fail
  // closed). The same call feeds the operator's pre-send check.
  const agreementHref = resolveAgreementUrl(src.business.agreementUrl);

  return {
    business: {
      name: src.business.name,
      trade: src.business.industry?.trim() || null,
      city: displayCity(src.business.city, src.business.address),
      ownerFirstName: firstNameOf(src.business.ownerName),
    },
    priced,
    allClean: computed.allClean === true,
    leakRows: [...leakRows, ...customRows],
    cleanRows,
    totalLow: ledger.totalLow,
    totalHigh: ledger.totalHigh,
    annualLow: ledger.annualLow,
    annualHigh: ledger.annualHigh,
    // Marker-repaired and overlap-reworded, digits untouched. The sentence was
    // frozen when the operator saved it, so a row written before either rule
    // carries the old wording, which would otherwise print under the new total.
    derivation: repairDerivation(markCurrency(computed.derivation)),
    overlapAppliedPct: computed.overlapAppliedPct ?? 0,
    capped: computed.capped === true,
    assumedCount: computed.assumedCount ?? 0,
    installed,
    omitted,
    installedCount: installed.length,
    mode,
    foundingFeeCad: FOUNDING_FEE_CAD,
    setupFeeCad: SETUP_FEE_CAD,
    monthlyRetainerCad: MONTHLY_RETAINER_CAD,
    ...(agreementHref ? { agreement: { label: "Sign the agreement", href: agreementHref } } : {}),
    // One payment link per mode. No link for this mode, no Pay button. The
    // button is the one place the offer page names the currency, and it names
    // it after the figure: "Pay $1,500 CAD" (owner's wording, 2026-12-23).
    ...(PAYMENT_URLS[mode]
      ? { payment: { label: "Pay $" + PAY_NOW_CAD[mode].toLocaleString("en-CA") + " CAD", href: PAYMENT_URLS[mode] as string } }
      : {}),
  };
}
