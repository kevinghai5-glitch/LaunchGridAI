// Verifies the leak calculator — the arithmetic and the five behaviours the
// owner named as non-negotiable when the standalone HTML was ported.
// Run: node_modules/.bin/tsx scripts/verify-calculator.ts
//
// Hermetic: pure functions only, no DB, no network. Runs on a fresh clone.

import {
  computeAssessment,
  emptyInputs,
  roundFigure,
  rangeText,
  money,
  CUSTOM_ROW_COUNT,
  answerIndex,
  EMERGENCY_JOB_MULTIPLIER,
  EMERGENCY_SHARE,
  MIN_PRICED_ROW_CAD,
  WASTED_TRIP_CAD,
  type CalculatorInputs,
} from "../src/lib/leak-calculator";
import { QUESTIONS as LEAKS, SIZING, workflowById } from "../src/lib/workflow-catalogue";
import { readFileSync } from "fs";
import { join } from "path";

let pass = 0;
const failures: string[] = [];
function check(name: string, cond: boolean, detail = ""): void {
  if (cond) pass++;
  else failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
}
function eq(name: string, a: unknown, b: unknown): void {
  check(name, Object.is(a, b), `got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
}
const ROOT = join(__dirname, "..");
const read = (p: string): string => readFileSync(join(ROOT, p), "utf8");
const IDS = ["missed", "afterhours", "speed", "quotes", "noshow", "peak"] as const;
const all = (i: number) => Object.fromEntries(IDS.map((id) => [id, i]));
/** The index of the LAST option — the worst on some questions, the assumed
 *  "don't know" on others; never the covered one. */
const last = () => Object.fromEntries(LEAKS.map((q) => [q.id, q.options.length - 1]));

/** A filled sheet: 60 enquiries, $3,000 a job, all six answered at their last
 *  (worst or don't-know) option. Deliberately extreme — this one trips the
 *  plausibility cap, which makes it the right fixture for proving the ledger
 *  still reconciles once the cap has compressed every row. */
function filled(over: Partial<CalculatorInputs> = {}): CalculatorInputs {
  return {
    ...emptyInputs(),
    monthlyEnquiries: 60,
    avgJobValue: 3000,
    answers: last(),
    ...over,
  };
}

/** The same business answering mildly — a leak in every area, but a credible
 *  one, so the cap does NOT fire. Use this to test the overlap discount on its
 *  own: under the cap, k is whatever the cap computes and the overlap setting no
 *  longer moves the total. */
function mild(over: Partial<CalculatorInputs> = {}): CalculatorInputs {
  return {
    ...filled(),
    answers: all(1),
    ...over,
  };
}

// ── A · Two numbers, then the six questions ─────────────────────────────────
eq("A0 two sizing questions, asked first", SIZING.map((q) => q.id).join(","), "monthlyEnquiries,avgJobValue");
check("A0b …asked outright, in the owner's words",
  /how many enquiries a month/i.test(SIZING[0].prompt) && /average job worth/i.test(SIZING[1].prompt));
eq("A0c …and labelled on the page", SIZING.map((q) => q.label).join(" | "),
  "Enquiries a month (calls, forms and DMs) | Average job value");
eq("A1 exactly six questions", LEAKS.length, 6);
eq("A2 the six, in order", LEAKS.map((l) => l.id).join(","), IDS.join(","));
check("A2b past customers is gone — it is scope question 3 on the Zoom, not a leak row",
  !LEAKS.some((l) => l.id === "reactivate" || /past customer/i.test(l.label)));
eq("A3 exactly two custom rows", CUSTOM_ROW_COUNT, 2);
check("A4 every option carries a consequence line", LEAKS.every((l) => l.options.every((o) => o.consequence.length > 0)));
check("A5 every question maps to real workflows", LEAKS.every((l) => l.mapsToWorkflows.length > 0 && l.mapsToWorkflows.every((id) => Boolean(workflowById(id)))));
check("A6 the first option of every question is the clean one", LEAKS.every((l) => {
  const o = l.options[0];
  return o.band[1] === 0 && (o.emergencyBand?.[1] ?? 0) === 0;
}));
// The missed-visit row prices off a show factor, not the close rate — an already
// booked job does not get re-filtered through the enquiry close rate.
eq("A7 the missed-visit row overrides the close rate", LEAKS.find((l) => l.id === "noshow")?.showFactor, 0.5);
check("A8 the missed-visit row counts the wasted trip", LEAKS.find((l) => l.id === "noshow")?.wastedTrip === true);
check("A9 every after-hours answer says what happens to an emergency",
  LEAKS.find((l) => l.id === "afterhours")!.options.every((o) => Array.isArray(o.emergencyBand)));
check("A10 no question asks \"do you have\" — every one asks what happens",
  LEAKS.every((l) => !/\bdo you have\b/i.test(l.prompt)));
eq("A11 the mappings the spec names",
  JSON.stringify(Object.fromEntries(LEAKS.map((l) => [l.id, l.mapsToWorkflows]))),
  JSON.stringify({
    missed: ["missed-call-text-back", "instant-lead-response", "owner-hot-lead-notification"],
    afterhours: ["after-hours-auto-reply", "instant-lead-response"],
    speed: ["instant-lead-response"],
    quotes: ["estimate-follow-up", "lead-nurture-no-booking"],
    noshow: ["booking-confirmation-reminders", "appointment-cancelled-stop-reminders", "no-show-recovery"],
    peak: ["instant-lead-response", "after-hours-auto-reply", "missed-call-text-back"],
  }));
{
  const r = computeAssessment(mild());
  const phone = r.rows.find((x) => x.id === "missed")!;
  check("A12 a row's fix line names its workflows from the catalogue",
    phone.fix === "Missed Call Text-Back, Instant Lead Response and Owner Hot-Lead Alert.", phone.fix);
}

// ── R · THE WORDS MAY CHANGE, THE PRICING MAY NOT ────────────────────────────
// Which answer maps to which band, spelled out. The wording above each band is
// rewritten from time to time; a reworded answer that quietly lands on another
// band would quote a client a different number, and nothing else would notice.
eq("R1 every answer still prices at its own band",
  JSON.stringify(LEAKS.map((q) => [q.id, q.exposure, q.showFactor ?? null, q.wastedTrip ?? false,
    q.options.map((o) => [...o.band, ...(o.emergencyBand ?? []), o.assumed ? "?" : ""])])),
  JSON.stringify([
    ["missed", 0.15, null, false, [[0, 0, ""], [0.25, 0.4, ""], [0.45, 0.65, ""], [0.35, 0.55, "?"]]],
    ["afterhours", 0.28, null, false, [[0, 0, 0, 0, ""], [0.15, 0.3, 0, 0, ""], [0.15, 0.3, 0.6, 0.85, ""], [0.3, 0.5, 0.7, 0.9, ""], [0.22, 0.4, 0.5, 0.75, "?"]]],
    ["speed", 0.55, null, false, [[0, 0, ""], [0.04, 0.09, ""], [0.12, 0.25, ""], [0.1, 0.2, "?"]]],
    ["quotes", 0.3, null, false, [[0, 0, ""], [0.05, 0.12, ""], [0.12, 0.22, ""], [0.28, 0.45, ""]]],
    ["noshow", 0.35, 0.5, true, [[0, 0, ""], [0.08, 0.15, ""], [0.12, 0.2, ""], [0.1, 0.18, "?"]]],
    ["peak", 0.17, null, false, [[0, 0, ""], [0.15, 0.3, ""], [0.4, 0.6, ""], [0.25, 0.45, "?"]]],
  ]));
eq("R2 the row names", LEAKS.map((q) => q.label).join(" | "),
  "Missed calls | Nights and weekends | Slow replies | Quotes that go quiet | No-shows | Busy weeks");
for (const q of LEAKS) for (const o of q.options) {
  check(`R3 ${q.id}: the line under "${o.text}" is 12 words or fewer`, o.consequence.split(/\s+/).length <= 12, o.consequence);
}
check("R4 no em dash in any question, answer or result line",
  !/—/.test(LEAKS.flatMap((q) => [q.label, q.prompt, ...q.options.flatMap((o) => [o.text, o.consequence])]).join("")));

// ── B · ROWS RECONCILE WITH THE TOTAL (the ledger law) ───────────────────────
// A prospect who adds the column must land exactly on the bottom line. This is
// the reason the total is summed from the ROUNDED row figures rather than
// computed from unrounded ones and rounded at the end.
{
  const r = computeAssessment(filled());
  const sumLow = [...r.rows, ...r.customRows].reduce((a, x) => a + (x.monthlyLow ?? 0), 0);
  const sumHigh = [...r.rows, ...r.customRows].reduce((a, x) => a + (x.monthlyHigh ?? 0), 0);
  eq("B1 rows sum EXACTLY to the total (low)", sumLow, r.totalLow);
  eq("B2 rows sum EXACTLY to the total (high)", sumHigh, r.totalHigh);
  check("B3 the total is non-zero on a filled sheet", r.totalHigh > 0, `total ${r.totalLow}–${r.totalHigh}`);
}
// Same law with custom rows in play, and at a different scale.
{
  const r = computeAssessment(filled({
    monthlyEnquiries: 200, avgJobValue: 7500,
    customRows: [{ label: "Van wraps", jobsPerMonth: 1 }, { label: "Referrals", jobsPerMonth: 0.5 }],
  }));
  const sumLow = [...r.rows, ...r.customRows].reduce((a, x) => a + (x.monthlyLow ?? 0), 0);
  const sumHigh = [...r.rows, ...r.customRows].reduce((a, x) => a + (x.monthlyHigh ?? 0), 0);
  eq("B4 rows still sum exactly with custom rows (low)", sumLow, r.totalLow);
  eq("B5 rows still sum exactly with custom rows (high)", sumHigh, r.totalHigh);
  check("B6 custom rows are priced", (r.customRows[0].monthlyHigh ?? 0) > 0);
}
// And across a spread of shapes, because rounding drift is the failure mode.
{
  let allReconcile = true;
  for (const vol of [7, 23, 60, 140, 400]) {
    for (const jv of [450, 900, 3000, 12000]) {
      const r = computeAssessment(filled({ monthlyEnquiries: vol, avgJobValue: jv }));
      const s = [...r.rows, ...r.customRows].reduce((a, x) => a + (x.monthlyLow ?? 0), 0);
      const h = [...r.rows, ...r.customRows].reduce((a, x) => a + (x.monthlyHigh ?? 0), 0);
      if (s !== r.totalLow || h !== r.totalHigh) allReconcile = false;
    }
  }
  check("B7 reconciles across 20 different business shapes", allReconcile);
}

// ── C · The overlap discount is applied AND disclosed ────────────────────────
{
  const r = computeAssessment(mild());
  check("C0 the mild fixture is below the cap", !r.capped);
  eq("C1 the default overlap is applied at 30%", r.overlapAppliedPct, 30);
  check("C2 the overlap is stated in the derivation the prospect reads — as the rule, not a hedge",
    /Each lead is counted once/.test(r.derivation) && /trimmed 30%/.test(r.derivation) &&
      !/discount|already cut|rows add up to the total/.test(r.derivation), r.derivation);
  // Removing the overlap must raise the total — proof it is actually applied.
  const less = computeAssessment(mild({ overlapPct: 0 }));
  check("C3 removing the overlap raises the total", less.totalHigh > r.totalHigh,
    `0% → ${less.totalHigh}, 30% → ${r.totalHigh}`);
  eq("C4 no overlap means no cut disclosed", less.overlapAppliedPct, 0);
  // And the ledger law holds at every overlap setting.
  const s = [...less.rows, ...less.customRows].reduce((a, x) => a + (x.monthlyLow ?? 0), 0);
  eq("C5 reconciles with the overlap off", s, less.totalLow);
}

// ── D · The plausibility cap fires and is labelled ───────────────────────────
{
  // A small shop with a huge job value: the raw leak would exceed a credible
  // share of revenue, so the cap must compress it and say so.
  const r = computeAssessment(filled({ monthlyEnquiries: 8, avgJobValue: 20000, capPct: 20 }));
  check("D1 the cap fires on an implausible total", r.capped, `capped=${r.capped}`);
  check("D2 the capped total still reconciles",
    [...r.rows, ...r.customRows].reduce((a, x) => a + (x.monthlyLow ?? 0), 0) === r.totalLow);
  const uncapped = computeAssessment(mild());
  check("D3 a plausible total is NOT capped", !uncapped.capped);
  // The cap is a ceiling, not a floor: it only ever reduces.
  check("D4 the cap only compresses", r.overlapAppliedPct >= 30,
    `cut ${r.overlapAppliedPct}% — a fired cap must cut at least as hard as the overlap alone`);
  // The cap holds the LOW end. The sentence used to say "the total stays under
  // 20%", which a reader who multiplied the numbers out found false for the high
  // end (Crangle: CAD $12,200 against CAD $36,000 turnover is 34%). It must say
  // what is held, against which turnover — and that must be true.
  const turnover = 8 * 0.3 * 20000; // enquiries × default close rate × job value
  check("D5 the cap sentence names the low end and the turnover it is measured against",
    /the low end of the range comes to about 20% of the CAD \$48,000 a month those figures imply you turn over/.test(r.derivation) &&
      !/the total stays under/.test(r.derivation), r.derivation);
  check("D6 …and the low end really is about that share",
    Math.abs(r.totalLow / turnover - 0.2) <= 0.02, `low ${r.totalLow} is ${((r.totalLow / turnover) * 100).toFixed(1)}% of ${turnover}`);
  check("D7 the method claims no published source for our own bands",
    !/benchmark/i.test(r.derivation) && !/benchmark/i.test(uncapped.derivation), r.derivation);
}

// ── E · Clean answers, and the all-clean outcome ─────────────────────────────
{
  const r = computeAssessment(filled({ answers: all(0) }));
  check("E1 every row reads clean", r.rows.every((x) => x.clean));
  eq("E2 the total is zero", r.totalHigh, 0);
  check("E3 allClean is set", r.allClean);
  // The honest-disqualify path: a specific, deliberate message — not an empty
  // page and not an error.
  check("E4 the all-clean state says so plainly",
    /came back covered/.test(r.derivation) && /nothing is leaking/.test(r.derivation), r.derivation);
  check("E5 a clean row carries no figure", r.rows.every((x) => x.monthlyLow === null));
}
// Mixed: some clean, some leaking.
{
  const r = computeAssessment(filled({ answers: { afterhours: 0, missed: 2, speed: 0, quotes: 2, noshow: 0, peak: 2 } }));
  eq("E6 three areas clean", r.cleanCount, 3);
  check("E7 not flagged all-clean when something leaks", !r.allClean);
  check("E8 the clean count is disclosed", /3 areas came back clean/.test(r.derivation), r.derivation);
}

// ── F · "Don't know" prices at the second-worst band and is labelled ─────────
for (const id of ["afterhours", "missed", "speed", "noshow", "peak"]) {
  const leak = LEAKS.find((l) => l.id === id)!;
  const assumedIdx = leak.options.findIndex((o) => o.assumed);
  check(`F1 ${id} has a "don't know" option`, assumedIdx >= 0);
  const bands = leak.options.map((o) => (o.band ?? [0, 0])[1]);
  const sorted = [...bands].sort((a, b) => b - a);
  eq(`F2 ${id} prices "don't know" at the second-worst band`, bands[assumedIdx], sorted[1]);
}
{
  const r = computeAssessment(filled({ answers: { afterhours: 4, missed: 3, speed: 3, quotes: 2, noshow: 3, peak: 3 } }));
  eq("F3 five assumed answers counted", r.assumedCount, 5);
  check("F4 assumed rows are flagged for the screen", r.rows.filter((x) => x.assumed).length === 5);
  check("F5 the assumed count is disclosed", /5 rows marked assumed/.test(r.derivation), r.derivation);
}

// ── G · Nothing is priced until both numbers are present ─────────────────────
{
  const r = computeAssessment({ ...emptyInputs(), answers: all(2) });
  check("G1 not ready without the two numbers", !r.ready);
  eq("G2 no total without them", r.totalHigh, 0);
  check("G3 it asks for them plainly", /Add your two numbers/.test(r.derivation), r.derivation);
  check("G4 no row carries a figure", r.rows.every((x) => x.monthlyLow === null));
  // COVERED IS DECIDED BY THE ANSWER. Every answer used to price at zero before
  // the numbers were in, and "priced at zero" was how a row counted as clean — so
  // a half-filled sheet read as a business with nothing leaking.
  check("G6 leaking answers are not read as covered before the numbers are in", !r.allClean && r.cleanCount === 0,
    `allClean=${r.allClean} clean=${r.cleanCount}`);
}
{
  const r = computeAssessment(filled({ avgJobValue: null }));
  check("G5 one number alone is not enough", !r.ready && r.totalHigh === 0);
}

// ── H · Rounding reads as an estimate ────────────────────────────────────────
eq("H1 under 800 rounds to 50", roundFigure(437), 450);
eq("H2 800–4000 rounds to 100", roundFigure(1234), 1200);
eq("H3 over 4000 rounds to 500", roundFigure(7340), 7500);
eq("H4 range formatting drops the second dollar sign", rangeText(1200, 2400), "$1,200–2,400");
eq("H5 money is CAD-grouped", money(18500), "$18,500");

// ── N · THE FLOOR — no token figures ─────────────────────────────────────────
// "Past customers & old quotes — CAD $50–50/mo" came from pricing a handful of
// jobs a year as a monthly figure and rounding to $50 steps: both ends of any
// range under ~$75 collapse onto one step. No priced row may be under the floor
// or a single figure repeated — anywhere, at any business size.
{
  let offenders = 0;
  let belowFloorSeen = 0;
  for (const vol of [2, 5, 9, 15, 40, 120]) {
    for (const jv of [120, 300, 900, 3000]) {
      for (const i of [1, 2, 3]) {
        const answers = Object.fromEntries(LEAKS.map((q) => [q.id, Math.min(i, q.options.length - 1)]));
        const r = computeAssessment(filled({ monthlyEnquiries: vol, avgJobValue: jv, answers }));
        for (const x of r.rows) {
          if (x.monthlyHigh === null || x.monthlyLow === null) {
            if (x.answerText !== null && !x.clean) belowFloorSeen++;
            continue;
          }
          if (x.monthlyHigh < MIN_PRICED_ROW_CAD || x.monthlyLow === x.monthlyHigh || x.monthlyLow <= 0) offenders++;
        }
        const s = r.rows.reduce((a, x) => a + (x.monthlyLow ?? 0), 0) + r.customRows.reduce((a, x) => a + (x.monthlyLow ?? 0), 0);
        if (s !== r.totalLow) offenders++;
      }
    }
  }
  eq("N1 across 72 business shapes, no priced row is under the floor or one repeated figure", offenders, 0);
  check("N2 the sweep actually reaches rows the floor removes (else N1 proves nothing)", belowFloorSeen > 0, `${belowFloorSeen}`);
  const tiny = computeAssessment(filled({ monthlyEnquiries: 2, avgJobValue: 120, answers: all(1) }));
  check("N3 a sheet whose every gap is under the floor says so, not \"answer the questions\"",
    tiny.totalHigh === 0 && /under CAD \$100/.test(tiny.derivation), tiny.derivation);
}

// ── O · After hours: the emergency is priced as an emergency ────────────────
{
  const q = LEAKS.find((l) => l.id === "afterhours")!;
  const routed = q.options.findIndex((o) => o.band[1] > 0 && (o.emergencyBand?.[1] ?? 0) === 0);
  const unrouted = q.options.findIndex((o) => o.band[1] === q.options[routed].band[1] && (o.emergencyBand?.[1] ?? 0) > 0);
  check("O0 the fixture pair exists — same routine band, emergencies routed vs not", routed > 0 && unrouted > 0);
  const base = { ...all(0), afterhours: routed };
  const a = computeAssessment(mild({ answers: base, overlapPct: 0 }));
  const b = computeAssessment(mild({ answers: { ...base, afterhours: unrouted }, overlapPct: 0 }));
  const ra = a.rows.find((x) => x.id === "afterhours")!;
  const rb = b.rows.find((x) => x.id === "afterhours")!;
  check("O1 leaving emergencies unanswered costs more than routing them", (rb.monthlyHigh ?? 0) > (ra.monthlyHigh ?? 0),
    `${ra.monthlyHigh} vs ${rb.monthlyHigh}`);
  // Stated from the model, not read from the code: 60 × 0.28 × 30% × 3000 × the
  // routine share at the routine band, plus the emergency share at the multiplier.
  const expectHigh = 60 * q.exposure * 0.3 * 3000 *
    ((1 - EMERGENCY_SHARE) * q.options[unrouted].band[1] + EMERGENCY_SHARE * EMERGENCY_JOB_MULTIPLIER * q.options[unrouted].emergencyBand![1]);
  eq("O2 the unrouted row is exactly the model's figure, rounded", rb.monthlyHigh, roundFigure(expectHigh));
  check("O3 the multiplier is disclosed in the method sentence", /emergency is priced at 2× a routine job/.test(b.derivation), b.derivation);
  check("O4 …and only when an emergency is actually priced", !/emergency/.test(a.derivation), a.derivation);
}

// ── P · Missed visits count the wasted trip ─────────────────────────────────
{
  const q = LEAKS.find((l) => l.id === "noshow")!;
  const r = computeAssessment(mild({ answers: { ...all(0), noshow: 2 }, overlapPct: 0 }));
  const row = r.rows.find((x) => x.id === "noshow")!;
  const expectHigh = 60 * q.exposure * q.options[2].band[1] * (q.showFactor! * 3000 + WASTED_TRIP_CAD);
  eq("P1 the missed-visit row is the empty slot plus the trip", row.monthlyHigh, roundFigure(expectHigh));
  check("P2 the trip is disclosed in the method sentence", /wasted trip, at CAD \$150/.test(r.derivation), r.derivation);
}

// ── Q · BLANK STAYS BLANK ────────────────────────────────────────────────────
// Number(null) is 0, and 0 is the COVERED answer. Both save routes ran the raw
// answer through Number(), so every unanswered question was saved as "covered":
// the calculator sends all six as null the moment the numbers are typed, and
// the offer then printed "Something answers within minutes" as the prospect's
// own words and priced the row at nothing. Found live on Crangle's record.
{
  eq("Q1 an unanswered question (null) stays unanswered", answerIndex(null, 4), null);
  eq("Q2 …and so does undefined", answerIndex(undefined, 4), null);
  eq("Q3 …and an empty select value", answerIndex("", 4), null);
  eq("Q4 option 0 is still a real answer", answerIndex(0, 4), 0);
  eq("Q5 the last option is a real answer", answerIndex(3, 4), 3);
  eq("Q6 an index past the options is not", answerIndex(4, 4), null);
  eq("Q7 negative or fractional is not", answerIndex(-1, 4) ?? answerIndex(1.5, 4), null);
  eq("Q8 a numeric string from a form still reads", answerIndex("2", 4), 2);
  for (const rel of ["src/app/api/leak-assessment/[businessId]/route.ts", "src/app/api/intake/[businessId]/route.ts"]) {
    const src = read(rel).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
    check(`Q9 ${rel} reads answers through answerIndex`, /answerIndex\(/.test(src) && !/Number\(raw\)/.test(src));
  }
  const route = read("src/app/api/leak-assessment/[businessId]/route.ts");
  check("Q10 a cleared number field saves as blank, not 0", /if \(v === null \|\| v === ""\) return null;/.test(route));
}

// ── I · The page is written for the prospect ─────────────────────────────────
// Screen-shared live, so a single operator-facing phrase is a real defect.
{
  const page = read("src/app/(present)/library/[id]/calculator/page.tsx");
  const lib = read("src/lib/leak-calculator.ts");
  // Only the rendered strings matter — comments explain the rule and legitimately
  // name it. Strip them before scanning.
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
  const questionText = [...SIZING.map((q) => q.prompt), ...LEAKS.flatMap((q) => [q.label, q.prompt, ...q.options.flatMap((o) => [o.text, o.consequence])])].join("\n");
  const rendered = strip(page) + strip(lib) + questionText;
  for (const phrase of ["their answers", "the operator", "the prospect", "Kevin", "sales call", "screen-share"]) {
    check(`I1 no operator-facing phrase: "${phrase}"`, !new RegExp(phrase, "i").test(rendered));
  }
  const code = strip(page);
  check("I2 the measured section, its callout and the install panels are gone",
    !/What I measured|scan can.?(?:&apos;)?t see|Show what we install|workflowById|bookingLink/.test(code));
  check("I4 every answer is a button: no dropdown anywhere", !/<select|<option/.test(code) && /aria-pressed/.test(code));
  // Money is "$" on this page and nowhere else a client reads: see verify-phase4 J1c.
  check("I13 every question uses the same answer buttons", !/chip/i.test(page) && (page.match(/className="answer"/g) ?? []).length === 1);
  check("I5 nothing on the page writes CAD", !/CAD \$|\bcad\(|\bcadRange\(/.test(code.replace("/CAD (?=\\$)/g", "")));
  check("I6 the method sentence loses its CAD on the way in", /replace\(\/CAD \(\?=\\\$\)\/g, ""\)/.test(page) && /methodText\(computed\.derivation\)/.test(page));
  check("I7 one typeface: no serif, no monospace", !/Georgia|[^-]serif'|--font-serif|--font-mono|monospace|Menlo/.test(code));
  // The look is reclaimedhq.net/scan's, value for value. These are its hard rules.
  const css = page.slice(page.indexOf("const CSS = `"), page.indexOf("`;", page.indexOf("const CSS = `")));
  check("I8 capitals on the small gold label only",
    (code.match(/text-transform|textTransform/g) ?? []).length === 1 && /\.eyebrow\{[^}]*text-transform:uppercase/.test(css));
  check("I10 only the website's corners", Array.from(css.matchAll(/border-radius:([^;}]+)/g)).every((m) => ["9999px", "28px", "18px"].includes(m[1])));
  check("I12 money lost is red, covered is green, and neither is gold",
    /\.leak-amount\{[^}]*var\(--loss\)/.test(css) && /\.leak-covered\{[^}]*var\(--clean\)/.test(css) &&
      /\.is-loss\{color:rgb\(var\(--loss\)\)/.test(css) && /\.is-clean\{color:rgb\(var\(--clean\)\)/.test(css));
  check("I11 no colour outside the website's palette",
    !/#[0-9a-fA-F]{3,8}\b/.test(css) && Array.from(css.matchAll(/rgba\(([^)]*)\)/g)).every((m) => m[1].startsWith("26,24,20,")));
  check("I9 the cited research is gone", !/CallRail|InsideSales|MIT |sales-activity|reminder studies/i.test(code));
  for (const severity of ["worth_fixing", "severity", "critical", "urgent"]) {
    check(`I3 no severity language on the page: "${severity}"`, !new RegExp(severity, "i").test(strip(page)));
  }
}

// ── J · The saved figure is what downstream reads ────────────────────────────
{
  const route = read("src/app/api/leak-assessment/[businessId]/route.ts");
  check("J1 saving computes server-side", /computeAssessment\(inputs\)/.test(route));
  check("J2 the computed result is frozen onto the row", /computed:\s*computed as unknown as object/.test(route));
  check("J3 reads return the FROZEN result, not a recomputation",
    /computed:\s*row\.computed/.test(route),
    "a read must not re-run the maths — that is what makes the documents agree");
  const schema = read("prisma/schema.prisma");
  check("J4 one assessment per business", /businessId String @unique/.test(schema));
}

// ── Report ───────────────────────────────────────────────────────────────────
if (failures.length > 0) {
  console.error(`\n✗ verify-calculator: ${failures.length} FAILED, ${pass} passed\n`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  console.error("");
  process.exit(1);
}
console.log(`✓ verify-calculator: ${pass} assertions passed`);
