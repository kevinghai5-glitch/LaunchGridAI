// CRM configuration — the single source of truth for the full lead lifecycle
// (cold → closed), niche prospecting recommendations, the North-American metro
// rotation the daily generator searches, and the review floor + ordering used
// to rank prospects. Mirrors the project convention: String DB columns + TS unions
// + a constants module (see src/lib/stages.ts and src/lib/call-queue.ts).
//
// The lead's lifecycle is driven by a SINGLE field — Business.status (the
// LeadStatus vocabulary from call-queue.ts). The CRM board maps each status to a
// column; the deal $ rides on the late columns. There is no parallel pipeline.

import type { LeadStatus, Tone } from "@/lib/call-queue";

// ---------------------------------------------------------------------------
// Lifecycle board — every CRM column + which lead statuses live in it
// ---------------------------------------------------------------------------

export type CrmStageId =
  | "SUGGESTED"
  | "QUEUED"
  | "ATTEMPTING"
  | "CALLBACK"
  | "INTERESTED"
  | "BOOKED"
  | "PROPOSAL"
  | "WON"
  | "LOST";

export interface CrmStageDef {
  id: CrmStageId;
  label: string;
  hint: string;
  tone: Tone;
  /** Lead statuses that map into this column. */
  statuses: LeadStatus[];
  /** When true the column carries deal $ (closing half of the funnel). */
  money?: boolean;
  /** When true the column is drawn on the board. */
  board?: boolean;
}

// Ordered left → right as a lead travels from cold prospect to closed deal.
//
// EVERY stage stays in this list, and every status keeps mapping to one. Only
// the two marked `board: true` are DRAWN — see CRM_BOARD_STAGES below.
export const CRM_STAGES: CrmStageDef[] = [
  { id: "SUGGESTED", label: "New Leads", hint: "Awaiting your approval", tone: "muted", statuses: ["SUGGESTED"] },
  { id: "QUEUED", label: "To Call", hint: "Cold-call list", tone: "neutral", statuses: ["QUEUED"] },
  { id: "ATTEMPTING", label: "Attempted", hint: "Called · no answer yet", tone: "neutral", statuses: ["CALLED", "NO_ANSWER"] },
  { id: "CALLBACK", label: "Callback", hint: "Scheduled to call back", tone: "accent", statuses: ["CALLBACK"] },
  { id: "INTERESTED", label: "Warm", hint: "Said yes · audit sent", tone: "accent", statuses: ["WAITING"] },
  { id: "BOOKED", label: "Zoom Booked", hint: "Add whoever booked · rebook no-shows", tone: "success", statuses: ["BOOKED_ZOOM", "ZOOM_NO_SHOW"], board: true },
  { id: "PROPOSAL", label: "Proposal Sent", hint: "Awaiting their yes", tone: "accent", statuses: ["PROPOSAL", "ZOOM_OPEN"], money: true },
  { id: "WON", label: "Client", hint: "Closed · retainer live", tone: "success", statuses: ["WON", "CLOSED"], money: true, board: true },
  { id: "LOST", label: "Lost", hint: "Dead / declined", tone: "muted", statuses: ["DEAD", "DECLINED"] },
];

/**
 * The columns the board actually draws.
 *
 * The pipeline is run in GoHighLevel, not here. This software needs one thing
 * from a lead's status — whether it has booked, because that is the gate on
 * generating its documents — so drawing seven columns of cold prospects was
 * showing thousands of businesses that had already said no, in a board nobody
 * drags cards on.
 *
 * The stages are HIDDEN, not deleted. Every LeadStatus is still valid, still
 * maps through stageForStatus, and still moves through the call queue and the
 * export untouched; those key off `status` directly and never off this list.
 * Restoring the full board is a one-line change back.
 */
export const CRM_BOARD_STAGES: CrmStageDef[] = CRM_STAGES.filter((s) => s.board);

/**
 * The statuses those two columns hold — BOOKED_ZOOM, ZOOM_NO_SHOW, WON, CLOSED.
 *
 * Derived from the board rather than typed out again, so "what the CRM shows"
 * and "what counts as this software's business" cannot drift apart: add a column
 * back and both surfaces widen together.
 *
 * This is deliberately TIGHTER than DELIVERABLE_STATUSES, which also admits
 * ZOOM_OPEN and PROPOSAL. Those are pipeline states, and the pipeline is run in
 * GoHighLevel.
 */
export const BOARD_STATUSES: LeadStatus[] = CRM_BOARD_STAGES.flatMap((s) => s.statuses);

// Statuses at which a lead has entered deliverable production — they've booked a
// Zoom (or moved past it: proposal sent / won). Only these leads (or any lead
// that already has generated work) belong in the Library and Studio; cold
// prospects stay out so those surfaces aren't cluttered with un-converted leads.
export const DELIVERABLE_STATUSES: LeadStatus[] = ["BOOKED_ZOOM", "ZOOM_NO_SHOW", "ZOOM_OPEN", "PROPOSAL", "WON", "CLOSED"];

const STATUS_TO_STAGE: Record<string, CrmStageId> = (() => {
  const map: Record<string, CrmStageId> = {};
  for (const stage of CRM_STAGES) {
    for (const s of stage.statuses) map[s] = stage.id;
  }
  return map;
})();

// Resolve a lead's board column from its status. Unknown statuses fall back to
// the Queued column so a lead is never lost off the board.
export function stageForStatus(status: string): CrmStageId {
  return STATUS_TO_STAGE[status] ?? "QUEUED";
}

// ---------------------------------------------------------------------------
// Prospect ranking — established businesses are called first.
//
// ONE floor: a business needs at least MIN_REVIEWS Google reviews to be a cold-
// call prospect at all (0 or a missing count included). NOTHING ELSE
// disqualifies — not rating, not a missing website, not size. Everyone over the
// floor is ranked most reviews first, then higher rating. This replaced a score
// that ranked by how WEAK a business looked, which floated the smallest
// operators to the top of every list.
// ---------------------------------------------------------------------------

export const MIN_REVIEWS = 5;

/** Size band a lead is tagged with, so results can be compared by size later. */
export type ReviewBand = "5-24" | "25-74" | "75+";

/** True iff the review count is a real number at or over the floor. */
export function isCallableProspect(reviews: number | null | undefined): boolean {
  return typeof reviews === "number" && Number.isFinite(reviews) && reviews >= MIN_REVIEWS;
}

/** The lead's band, or null below the floor / when the count is missing. */
export function reviewBand(reviews: number | null | undefined): ReviewBand | null {
  if (!isCallableProspect(reviews)) return null;
  const n = reviews as number;
  return n >= 75 ? "75+" : n >= 25 ? "25-74" : "5-24";
}

const orZero = (n: number | null | undefined): number =>
  typeof n === "number" && Number.isFinite(n) ? n : 0;

/** Most reviews first, then higher rating. Missing values count as 0. Returns 0
 *  on a full tie, so callers add their own deterministic tiebreak. */
export function compareProspects(
  a: { reviews: number | null | undefined; rating: number | null | undefined },
  b: { reviews: number | null | undefined; rating: number | null | undefined }
): number {
  return orZero(b.reviews) - orZero(a.reviews) || orZero(b.rating) - orZero(a.rating);
}

// Observable funnel gaps — derived only from real Places signals, never invented.
// Review volume is deliberately NOT a gap: the review band is the size signal,
// and an empty list is a valid answer (render nothing for it).
export function gapsFor(rating: number, hasWebsite: boolean): string[] {
  const gaps: string[] = [];
  if (!hasWebsite) gaps.push("No website detected");
  if (rating > 0 && rating < 4.2) gaps.push(`${rating.toFixed(1)}★ reputation gap`);
  return gaps;
}

// ---------------------------------------------------------------------------
// Daily prospecting — recommended niches + the metro rotation
// ---------------------------------------------------------------------------

// High-ticket, local-service niches whose customer LTV supports a premium
// retainer for the acquisition system we sell. Grouped into categories so the
// picker can filter (e.g. "just trades") — the shuffle control reshuffles which
// niches from the active category are shown.
export interface NicheCategory {
  id: string;
  label: string;
  niches: string[];
}

export const NICHE_CATEGORIES: NicheCategory[] = [
  {
    id: "trades",
    label: "Trades & Home Services",
    niches: [
      "Roofing",
      "HVAC",
      "Solar Installation",
      "Plumbing",
      "Electrical Contractor",
      "Landscaping & Hardscaping",
      "Pest Control",
      "Garage Door Repair",
      "Water Damage Restoration",
      "Window & Door Replacement",
      "Kitchen & Bath Remodeling",
      "Tree Service",
      "Foundation Repair",
      "Pool & Outdoor Living",
      "Commercial Cleaning",
      "Auto Body & Collision",
    ],
  },
  {
    id: "medical",
    label: "Medical & Dental",
    niches: [
      "Cosmetic Dentistry",
      "Dental Implants",
      "Orthodontics",
      "Chiropractic",
      "Physical Therapy",
      "Veterinary Clinic",
      "Fertility Clinic",
    ],
  },
  {
    id: "aesthetics",
    label: "Aesthetics & Wellness",
    niches: [
      "Med Spa",
      "Med Spa & Aesthetics",
      "Plastic Surgery",
      "Dermatology",
      "Med Weight Loss",
      "IV Therapy & Wellness",
      "Hair Restoration",
      "Fitness & Performance",
    ],
  },
  {
    id: "legal",
    label: "Legal",
    niches: [
      "Law Firm",
      "Personal Injury Lawyer",
      "Bankruptcy Lawyer",
      "Family Law Firm",
      "Estate Planning Attorney",
    ],
  },
  {
    id: "realestate",
    label: "Real Estate & Property",
    niches: [
      "Real Estate Team",
      "Mortgage Broker",
      "Property Management",
      "Custom Home Builder",
    ],
  },
  {
    id: "boutique",
    label: "Boutique & Lifestyle",
    niches: [
      "Salon & Spa",
      "Boutique Fitness Studio",
      "Bridal Boutique",
      "Interior Design Studio",
      "Pet Grooming & Boarding",
      "Photography Studio",
    ],
  },
];

// Flat pool (all categories) — kept for back-compat and the "All" filter.
export const NICHE_RECOMMENDATIONS: string[] = NICHE_CATEGORIES.flatMap((c) => c.niches);

// How many recommended-niche chips to surface in the picker at once.
export const NICHE_VISIBLE_COUNT = 12;

// Return a fresh random subset of the recommendation pool. Powers the picker's
// shuffle control. Pass a categoryId to restrict the pool to one category
// (falls back to the whole pool for "all" / unknown). Falls back to the whole
// pool if it's smaller than `count`.
export function sampleNiches(count = NICHE_VISIBLE_COUNT, categoryId?: string): string[] {
  const source =
    categoryId && categoryId !== "all"
      ? NICHE_CATEGORIES.find((c) => c.id === categoryId)?.niches ?? NICHE_RECOMMENDATIONS
      : NICHE_RECOMMENDATIONS;
  const pool = [...source];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(count, pool.length));
}

// Major North-American metros the generator rotates through under the hood.
// Google Places Text Search is local + caps at 60/query, so "best in NA" is
// achieved by aggregating across metros and serving the next unseen batch.
/** The metro rotation — DERIVED from the verified timezone map.
 *
 *  It used to be a second hand-written list of the same twenty cities. Two lists
 *  of the same thing drift: a metro added here and not there would be searched
 *  and then sourced with no time zone, and timezoneForCity() returns "" for an
 *  unknown city — so its leads would carry a blank zone into the dialer CSV and
 *  be called at whatever hour happened to come up.
 *
 *  Deriving it makes that unrepresentable: a metro cannot be in the rotation
 *  without a zone, because the zone map IS the rotation.
 */
import { METRO_TIMEZONES } from "./call-timing";

export const NA_METROS: string[] = Object.keys(METRO_TIMEZONES);

// Default batch size — the number pre-filled in the Opportunities count box.
// The operator types over it; a run is whatever he asks for, within the bounds
// below.
export const DAILY_BATCH_SIZE = 30;

// Bounds on an operator-chosen batch. The ceiling is not arbitrary: Google
// Places Text Search returns at most 60 results per query (3 pages, hard API
// cap), gatherProspects searches ~2x the target to leave room for scoring, and
// during a tight calling window only ~8 of the 20 metros are open — so ~480 raw
// results is the real ceiling at the worst hour, and that erodes further as the
// dedup set grows. 150 stays inside that even on a bad afternoon; asking for
// more would quietly return short rather than fail, which is worse. NOTE: the
// review floor (MIN_REVIEWS) now also drops raw results, so that ~480 is an
// upper bound on callable ones; the share it drops has not been measured.
export const MIN_BATCH_SIZE = 1;
export const MAX_BATCH_SIZE = 150;

// Clamp an operator-supplied batch size to the bounds above. Non-numeric,
// missing, or fractional input falls back to the default rather than erroring —
// a typo in the count box should never cost a generation.
export function clampBatchSize(value: unknown): number {
  // ABSENT is not the same as ZERO. Number("") and Number(null) are both 0,
  // which would clamp up to MIN_BATCH_SIZE — so clearing the count box to retype
  // it, then hitting Generate, would have sourced exactly ONE lead. Absent has
  // to mean "use the default" before any coercion happens.
  if (value === null || value === undefined) return DAILY_BATCH_SIZE;
  if (typeof value === "string" && value.trim() === "") return DAILY_BATCH_SIZE;

  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return DAILY_BATCH_SIZE;
  const floored = Math.floor(n);
  if (floored < MIN_BATCH_SIZE) return MIN_BATCH_SIZE;
  if (floored > MAX_BATCH_SIZE) return MAX_BATCH_SIZE;
  return floored;
}

// How long a declined lead stays suppressed before it can resurface (days).
export const DECLINE_COOLDOWN_DAYS = 90;
