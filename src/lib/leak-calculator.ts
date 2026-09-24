// The leak calculator — the arithmetic.
//
// The two sizing questions and the six leak questions — their wording, their
// answers, their bands and the workflows each one maps to — live in
// src/lib/workflow-catalogue.ts as SIZING and QUESTIONS, beside the fifteen
// workflows they point at. This file prices them. It is the FIRST of the two
// sources of truth about a client (the other is the intake form): what they
// told us on the call, priced against their own two numbers.
//
// PURE. No Prisma, no fetch, no React. The page renders it, the API stores its
// output, and the client-facing documents read that stored output — they never
// re-run this. One computation, one set of numbers, everywhere.
//
// EVERY STRING HERE IS READ BY THE PROSPECT. The calculator is screen-shared
// live on the sales call. There are no operator notes, no "their answers", no
// coaching text. If a line would embarrass us on a projector, it does not belong.

import { QUESTIONS, WORKFLOWS } from "./workflow-catalogue";

// ── The model ────────────────────────────────────────────────────────────────
//
//   exposure — the share of monthly enquiries this leak can even touch
//   band     — [low, high] share of those exposed enquiries that are lost
//
//   loss = enquiries × exposure × band × closeRate × jobValue
//
// Two questions price more than that, because pricing them the same as a
// Tuesday-afternoon enquiry undercounts them:
//
//   AFTER HOURS — an emergency is worth more than a routine job and is lost
//   faster, so EMERGENCY_SHARE of after-hours enquiries are priced separately:
//   at EMERGENCY_JOB_MULTIPLIER × the job value, against their own band.
//
//   MISSED VISITS — `showFactor` REPLACES the close rate (a missed visit is an
//   already-booked job, so what matters is the share that would have gone
//   ahead), and every missed visit also costs the drive: WASTED_TRIP_CAD.
//
// Old quotes and past customers are NOT a row any more. That list is scope
// question 3 on the Zoom, where it decides whether Database Reactivation is
// installed, and asking it twice is what produced a row priced off a handful of
// jobs a year — "CAD $50–50/mo", three orders of magnitude under its neighbours.

/** About one in five after-hours enquiries is an emergency — a leak, a flood, a
 *  door that will not close — for the home-exterior and emergency trades. */
export const EMERGENCY_SHARE = 0.2;
/** An emergency job is worth about twice a routine one: the call-out premium,
 *  and it is usually the start of a bigger job. */
export const EMERGENCY_JOB_MULTIPLIER = 2;
/** What a crew's drive to an empty house costs — fuel and an hour or two on the
 *  clock. Stated on the page wherever it is used. */
export const WASTED_TRIP_CAD = 150;

/** THE FLOOR. A row whose range tops out under this, or whose two ends round to
 *  the same figure, is not priced — not shown, and not in the total. One figure
 *  like "CAD $50–50/mo" beside four in the thousands makes a reader doubt every
 *  number on the page. */
export const MIN_PRICED_ROW_CAD = 100;

/** The rough-impact choices on a custom row, in jobs per month. */
export const CUSTOM_IMPACT_OPTIONS = [
  { value: 0, label: "— rough impact —" },
  { value: 0.5, label: "Costs about half a job a month" },
  { value: 1, label: "Costs about a job a month" },
  { value: 2, label: "Costs a couple of jobs a month" },
];

/** Exactly two. They exist for one case: a prospect volunteers something the six
 *  questions don't cover and it gets priced live rather than waved away. */
export const CUSTOM_ROW_COUNT = 2;

export const DEFAULT_CLOSE_RATE_PCT = 30;
export const DEFAULT_OVERLAP_PCT = 30;
export const DEFAULT_CAP_PCT = 20;

// ── Inputs and output ────────────────────────────────────────────────────────

export interface CustomRowInput {
  label: string;
  /** Jobs per month. 0 = the row is off. */
  jobsPerMonth: number;
}

export interface CalculatorInputs {
  monthlyEnquiries: number | null;
  avgJobValue: number | null;
  /** leak id → chosen option index, or null when unanswered. */
  answers: Record<string, number | null>;
  customRows: CustomRowInput[];
  closeRatePct: number;
  overlapPct: number;
  capPct: number;
}

export interface ComputedRow {
  id: string;
  label: string;
  /** The answer in the owner's words — null when unanswered. */
  answerText: string | null;
  consequence: string | null;
  /** The workflows that close it, by name — "Missed Call Text-Back, Instant Lead
   *  Response and Owner Hot-Lead Alert." — read from the catalogue at the moment
   *  of computing, never written out a second time. Frozen with the row. */
  fix: string;
  /** A "don't know" answer: priced, and labelled as assumed on screen. */
  assumed: boolean;
  /** This area came back tight. Renders as "no leak", not as a zero. */
  clean: boolean;
  /** Adjusted AND rounded. These are the figures shown, and they sum to the total.
   *  Null on a row that is unanswered, covered, or under the floor. */
  monthlyLow: number | null;
  monthlyHigh: number | null;
}

export interface ComputedAssessment {
  /** Both of their numbers are present. Nothing is priced until they are. */
  ready: boolean;
  rows: ComputedRow[];
  customRows: ComputedRow[];
  /** EXACTLY the sum of the rounded row figures above. See reconciliation note. */
  totalLow: number;
  totalHigh: number;
  annualLow: number;
  annualHigh: number;
  /** The overlap cut actually applied, as a whole percent — stated on the page. */
  overlapAppliedPct: number;
  /** The plausibility cap fired and compressed the total. Labelled on screen. */
  capped: boolean;
  answeredCount: number;
  cleanCount: number;
  assumedCount: number;
  /** Every answered area came back clean. A real outcome, not a failure. */
  allClean: boolean;
  /** The method sentence, in plain language, for the prospect to read. */
  derivation: string;
}

// ── Formatting ───────────────────────────────────────────────────────────────

export function money(n: number): string {
  return "$" + Math.round(n).toLocaleString("en-CA");
}

/** Round to a figure that reads like an estimate rather than a measurement.
 *  A precise-looking number implies precision we do not have. */
export function roundFigure(n: number): number {
  if (n >= 4000) return Math.round(n / 500) * 500;
  if (n >= 800) return Math.round(n / 100) * 100;
  return Math.round(n / 50) * 50;
}

/** "$1,200–2,400" — the trailing figure drops its dollar sign, as a range reads. */
export function rangeText(low: number, high: number): string {
  return money(low) + "–" + money(high).replace("$", "");
}

// ── THE MONEY LAW ────────────────────────────────────────────────────────────
// The currency marker comes FIRST, always: "CAD $1,290". Never "$1,290 CAD",
// never a bare "$1,290".
//
// It is one law with one reason. This calculator is screen-shared live, and the
// offer page is sent afterwards — the same person reads both. A page that says
// "$6,500 CAD" beside one that says "CAD $1,290" looks like two documents from
// two companies, on the screen where somebody decides to pay us.
//
// These two functions exist so there is ONE formatter, not one per surface.
// Three separately hand-rolled money strings survived several deliberate passes
// over this codebase before, for the simple reason that a "$" typed in JSX reads
// as prose. scripts/verify-phase4.ts section H renders the offer and reads the
// visible words; section J scans the source of both files, so a new bare "$"
// cannot be typed in the first place.

export function cad(n: number): string {
  return "CAD " + money(n);
}

export function cadRange(low: number, high: number): string {
  return "CAD " + rangeText(low, high);
}

/** Put the marker in front of any figure that is missing it. CHANGES NO DIGITS.
 *
 *  WHY THIS IS NEEDED EVEN THOUGH cad() EXISTS. `derivation` is a SENTENCE that
 *  is computed once and FROZEN on the row — the offer page reads the stored blob
 *  and never recomputes it, which is the whole point (a client is shown the
 *  numbers he was actually quoted, not what today's model would produce). That
 *  also means a row saved before this law was applied carries its old, unmarked
 *  sentence forever. Re-running the model to fix a currency marker would requote
 *  the client; leaving it prints "at $3,000 a job" underneath "CAD $6,550".
 *
 *  So the marker — and only the marker — is repaired at render. The predicate is
 *  deliberately identical to bareDollarFigures() in scripts/verify-phase4.ts:
 *  anything that check would flag, this repairs, and a figure somebody wrote in
 *  another currency on purpose ("US$84") is left exactly alone. */
export function markCurrency(text: string): string {
  return text.replace(/\$\s?\d[\d,]*(?:\.\d{1,2})?/g, (match, offset: number, whole: string) => {
    const before = whole.slice(Math.max(0, offset - 6), offset);
    if (/CAD\s*$/.test(before)) return match; // already marked
    if (/[A-Za-z]$/.test(before)) return match; // US$84 — a different currency
    return "CAD " + match.replace(/^\$\s+/, "$");
  });
}

// ── The floor, and the overlap sentence ─────────────────────────────────────

/** May this rounded range be shown to a client? See MIN_PRICED_ROW_CAD. */
export function isShownFigure(low: number, high: number): boolean {
  return low > 0 && high >= MIN_PRICED_ROW_CAD && low !== high;
}

/** How the rows are kept from double-counting, said as the rule it is. It used to
 *  read as an apology — "discounted 30% because the same lost lead can show up in
 *  more than one row" — which sounds like a hedge on the number rather than the
 *  reason it can be trusted.
 *
 *  The cap holds the LOW end only (see computeAssessment), so that is what the
 *  sentence says, with the turnover it was measured against printed beside it.
 *  "The total stays under 20%" was false for the high end — a reader who
 *  multiplied the three numbers out found a range reaching a third of turnover. */
export function overlapSentence(overlapPct: number, cap?: { pct: number; turnover: number }): string {
  const capText = cap
    ? `the low end of the range comes to about ${cap.pct}% of the ${cad(Math.round(cap.turnover))} a month those figures imply you turn over`
    : "";
  if (overlapPct <= 0) {
    return cap
      ? `Every row is scaled back until ${capText}. The total is those rows, added up.`
      : "Nothing is trimmed for overlap, so the total is simply the rows added up.";
  }
  return `Each lead is counted once: an 8pm call nobody answers is both an after-hours leak and a missed call, so every row is already trimmed ${overlapPct}% to take the double-count out${
    cap ? `, then scaled back again until ${capText}` : ""
  }. The total is those rows, added up.`;
}

/** Wording every assessment frozen before the current rules carries. `derivation`
 *  is never recomputed (that would requote the client), so it is re-worded at
 *  render — every figure is read back out of it, untouched. */
const OLD_OVERLAP_SENTENCE =
  /Every row is already cut (\d+)% — the same lost lead can show up in more than one, so the rows add up to the total\./;
/** No published source sets the share lost on each answer — those are our own
 *  bands — so the method sentence no longer claims one. */
const OLD_BENCHMARK_CLAIM = /, a (\d+)% close rate, and published industry benchmarks\./;

export function repairDerivation(derivation: string): string {
  return derivation
    .replace(OLD_OVERLAP_SENTENCE, (_m, pct: string) => overlapSentence(Number(pct)))
    .replace(OLD_BENCHMARK_CLAIM, (_m, pct: string) => ` and a ${pct}% close rate.`);
}

/**
 * The frozen assessment as a client may see it: every row that clears the floor,
 * and a total that is EXACTLY their sum.
 *
 * For anything computed since the floor existed this changes nothing —
 * computeAssessment never prices a sub-floor row — and the stored totals come
 * back as stored. For an assessment frozen before it, a sub-floor row (the old
 * "Past customers & old quotes — CAD $50–50/mo") loses its figure AND leaves the
 * total, so the column a client adds up still lands on the bottom line. No digit
 * of any surviving row moves.
 */
export function shownLedger(c: ComputedAssessment): {
  rows: ComputedRow[];
  customRows: ComputedRow[];
  totalLow: number;
  totalHigh: number;
  annualLow: number;
  annualHigh: number;
} {
  let dropLow = 0;
  let dropHigh = 0;
  const floor = (r: ComputedRow): ComputedRow => {
    if (r.monthlyLow === null || r.monthlyHigh === null) return r;
    if (isShownFigure(r.monthlyLow, r.monthlyHigh)) return r;
    dropLow += r.monthlyLow;
    dropHigh += r.monthlyHigh;
    return { ...r, monthlyLow: null, monthlyHigh: null };
  };
  const rows = c.rows.map(floor);
  const customRows = (c.customRows ?? []).map(floor);
  if (dropLow === 0 && dropHigh === 0) {
    return {
      rows,
      customRows,
      totalLow: c.totalLow,
      totalHigh: c.totalHigh,
      annualLow: c.annualLow ?? c.totalLow * 12,
      annualHigh: c.annualHigh ?? c.totalHigh * 12,
    };
  }
  const totalLow = c.totalLow - dropLow;
  const totalHigh = c.totalHigh - dropHigh;
  return { rows, customRows, totalLow, totalHigh, annualLow: totalLow * 12, annualHigh: totalHigh * 12 };
}

// ── Reading an answer off the wire ───────────────────────────────────────────

/** A saved answer: the option index, or null for "not answered".
 *
 *  BLANK STAYS BLANK. Both save routes used to run the raw value through
 *  Number(), and Number(null) is 0 — so every question left unanswered was saved
 *  as option 0, the covered answer. The calculator sends all six as null the
 *  moment the two numbers are typed, which put "Something answers within
 *  minutes — emergencies included" in the saved record for a prospect who was
 *  never asked, priced the row at nothing, and printed it on the offer as the
 *  prospect's own words. Only a whole number that names an option counts. */
export function answerIndex(raw: unknown, optionCount: number): number | null {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && /^\d+$/.test(raw.trim()) ? Number(raw) : NaN;
  return Number.isInteger(n) && n >= 0 && n < optionCount ? n : null;
}

// ── The computation ──────────────────────────────────────────────────────────

const WORKFLOW_NAME = new Map(WORKFLOWS.map((w) => [w.id, w.name]));

/** "A, B and C." — the workflows a question maps to, by their catalogue names. */
function namesOf(ids: readonly string[]): string {
  const names = ids.map((id) => WORKFLOW_NAME.get(id) ?? id);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0] ?? "";
  return list ? `${list}.` : "";
}

export function emptyInputs(): CalculatorInputs {
  return {
    monthlyEnquiries: null,
    avgJobValue: null,
    answers: Object.fromEntries(QUESTIONS.map((q) => [q.id, null])),
    customRows: Array.from({ length: CUSTOM_ROW_COUNT }, () => ({ label: "", jobsPerMonth: 0 })),
    closeRatePct: DEFAULT_CLOSE_RATE_PCT,
    overlapPct: DEFAULT_OVERLAP_PCT,
    capPct: DEFAULT_CAP_PCT,
  };
}

export function computeAssessment(input: CalculatorInputs): ComputedAssessment {
  const vol = Math.max(0, input.monthlyEnquiries ?? 0);
  const jv = Math.max(0, input.avgJobValue ?? 0);
  const closeRate = Math.min(1, Math.max(0.01, (input.closeRatePct || DEFAULT_CLOSE_RATE_PCT) / 100));
  const overlap = Math.min(1, Math.max(0, (input.overlapPct ?? DEFAULT_OVERLAP_PCT) / 100));
  const capShare = Math.min(1, Math.max(0.05, (input.capPct || DEFAULT_CAP_PCT) / 100));
  const ready = vol > 0 && jv > 0;

  // ── Pass 1 · raw figures, before any adjustment ───────────────────────────
  interface Raw { low: number; high: number; index: number; assumed: boolean; clean: boolean }
  const raw: (Raw | null)[] = [];
  let rawLow = 0;
  let answeredCount = 0;
  let cleanCount = 0;
  let assumedCount = 0;

  for (const q of QUESTIONS) {
    const idx = input.answers[q.id];
    if (idx === null || idx === undefined || !q.options[idx]) {
      raw.push(null);
      continue;
    }
    const opt = q.options[idx];
    answeredCount++;
    if (opt.assumed) assumedCount++;

    // COVERED IS DECIDED BY THE ANSWER, NOT BY THE PRICE. It used to be "the
    // priced figure came out at zero" — which is also what every answer prices
    // at before the two numbers are in, so a half-filled sheet read as a
    // business with nothing leaking.
    const clean = opt.band[1] === 0 && (opt.emergencyBand?.[1] ?? 0) === 0;
    if (clean) cleanCount++;

    let low: number;
    let high: number;
    if (opt.emergencyBand) {
      // After hours: routine enquiries at the job value, emergencies at
      // EMERGENCY_JOB_MULTIPLIER × it, each lost at its own rate.
      const base = vol * q.exposure * closeRate * jv;
      const routine = 1 - EMERGENCY_SHARE;
      const emergency = EMERGENCY_SHARE * EMERGENCY_JOB_MULTIPLIER;
      low = base * (routine * opt.band[0] + emergency * opt.emergencyBand[0]);
      high = base * (routine * opt.band[1] + emergency * opt.emergencyBand[1]);
    } else {
      // showFactor REPLACES the close rate on the missed-visit row, and that row
      // also pays for the drive — see the note at the top of this file.
      const perLost = (q.showFactor ?? closeRate) * jv + (q.wastedTrip ? WASTED_TRIP_CAD : 0);
      low = vol * q.exposure * opt.band[0] * perLost;
      high = vol * q.exposure * opt.band[1] * perLost;
    }
    raw.push({ low, high, index: idx, assumed: Boolean(opt.assumed), clean });
    rawLow += low;
  }

  const rawCustom: ({ low: number; high: number } | null)[] = [];
  for (let i = 0; i < CUSTOM_ROW_COUNT; i++) {
    const row = input.customRows[i];
    const jobs = row?.jobsPerMonth ?? 0;
    if (!jobs) {
      rawCustom.push(null);
      continue;
    }
    const entry = { low: jobs * jv * 0.8, high: jobs * jv * 1.2 };
    rawCustom.push(entry);
    rawLow += entry.low;
  }

  // ── The adjustment factor ─────────────────────────────────────────────────
  // Overlap first: one lost lead can appear in more than one row (an 8pm missed
  // call is two rows), so every row is cut by the same share. Then the
  // plausibility cap: if even the cut low estimate would exceed a share of their
  // estimated monthly revenue, compress until it doesn't. Both are stated on the
  // page — a total nobody believes is worth less than a smaller one they do.
  let k = 1 - overlap;
  let capped = false;
  const estimatedRevenue = vol * closeRate * jv;
  if (ready && estimatedRevenue > 0 && rawLow * k > estimatedRevenue * capShare) {
    k = (estimatedRevenue * capShare) / rawLow;
    capped = true;
  }

  // ── Pass 2 · adjust, round, apply the floor, and SUM THE ROUNDED FIGURES ──
  // The total is the sum of exactly the numbers printed beside each row. It is
  // not computed from the unrounded figures and rounded at the end — that would
  // leave a ledger whose column does not add up to its own bottom line, which is
  // the fastest way to lose an owner who reaches for a calculator. A row under
  // the floor is left unpriced and out of the total, for the same reason.
  const rows: ComputedRow[] = [];
  let totalLow = 0;
  let totalHigh = 0;
  let pricedEmergency = false;
  let pricedTrip = false;
  let belowFloor = 0;

  QUESTIONS.forEach((q, i) => {
    const r = raw[i];
    const fix = namesOf(q.mapsToWorkflows);
    if (!r) {
      rows.push({
        id: q.id, label: q.label, answerText: null, consequence: null,
        fix, assumed: false, clean: false, monthlyLow: null, monthlyHigh: null,
      });
      return;
    }
    const opt = q.options[r.index];
    let low: number | null = null;
    let high: number | null = null;
    if (ready && !r.clean) {
      const lo = roundFigure(r.low * k);
      const hi = roundFigure(r.high * k);
      if (isShownFigure(lo, hi)) {
        low = lo;
        high = hi;
        totalLow += lo;
        totalHigh += hi;
        if ((opt.emergencyBand?.[1] ?? 0) > 0) pricedEmergency = true;
        if (q.wastedTrip) pricedTrip = true;
      } else {
        belowFloor++;
      }
    }
    rows.push({
      id: q.id, label: q.label, answerText: opt.text, consequence: opt.consequence,
      fix, assumed: r.assumed, clean: r.clean, monthlyLow: low, monthlyHigh: high,
    });
  });

  const customRows: ComputedRow[] = [];
  for (let i = 0; i < CUSTOM_ROW_COUNT; i++) {
    const r = rawCustom[i];
    const label = input.customRows[i]?.label ?? "";
    const lo = r && ready ? roundFigure(r.low * k) : 0;
    const hi = r && ready ? roundFigure(r.high * k) : 0;
    const shown = Boolean(r && ready) && isShownFigure(lo, hi);
    if (shown) {
      totalLow += lo;
      totalHigh += hi;
    }
    customRows.push({
      id: `custom-${i}`, label, answerText: null, consequence: null, fix: "",
      assumed: false, clean: false, monthlyLow: shown ? lo : null, monthlyHigh: shown ? hi : null,
    });
  }

  const overlapAppliedPct = Math.round((1 - k) * 100);
  const allClean = answeredCount > 0 && cleanCount === answeredCount;

  // ── The method sentence, for the prospect ─────────────────────────────────
  let derivation: string;
  if (!ready) {
    derivation = "Add your two numbers above to start.";
  } else if (allClean) {
    derivation =
      "Every area we asked about came back covered. Nothing here is priced, because on these six questions nothing is leaking.";
  } else if (totalHigh === 0) {
    derivation =
      belowFloor > 0
        ? `What these answers leave open comes to under ${cad(MIN_PRICED_ROW_CAD)} a month an area, so none of it is priced.`
        : "Nothing priced yet — answer the questions above.";
  } else {
    const parts = [
      `Built from ${vol} enquiries a month at ${cad(jv)} a job and a ${Math.round(closeRate * 100)}% close rate.`,
      overlapSentence(
        Math.round(overlap * 100),
        capped ? { pct: Math.round(capShare * 100), turnover: estimatedRevenue } : undefined
      ),
    ];
    if (pricedEmergency) {
      parts.push(`An after-hours emergency is priced at ${EMERGENCY_JOB_MULTIPLIER}× a routine job.`);
    }
    if (pricedTrip) {
      parts.push(`Every missed visit also counts the wasted trip, at ${cad(WASTED_TRIP_CAD)}.`);
    }
    if (assumedCount > 0) {
      parts.push(`${assumedCount} row${assumedCount > 1 ? "s" : ""} marked assumed: not measured on your side.`);
    }
    if (cleanCount > 0) {
      parts.push(`${cleanCount} area${cleanCount > 1 ? "s" : ""} came back clean.`);
    }
    derivation = parts.join(" ");
  }

  return {
    ready,
    rows,
    customRows,
    totalLow,
    totalHigh,
    annualLow: totalLow * 12,
    annualHigh: totalHigh * 12,
    overlapAppliedPct,
    capped,
    answeredCount,
    cleanCount,
    assumedCount,
    allClean,
    derivation,
  };
}
