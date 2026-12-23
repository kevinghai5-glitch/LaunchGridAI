// The saved calculator, as a document a client can read: the two numbers they
// gave, each question with the answer they gave, what each one is costing a
// month, and the total. It is what "See your answers" on the offer opens.
//
// NOTHING IS WORKED OUT HERE. Every figure is read from the frozen computation
// the client watched on the call, through the same shownLedger the offer uses,
// so the rows on this sheet add up to the total on the offer.
//
// It carries only what was on the screen they were shown: no workflow names, no
// operator notes, no scores.

import { readComputed } from "./client-offer";
import { shownLedger } from "./leak-calculator";
import { QUESTIONS, SIZING } from "./workflow-catalogue";
import { displayCity } from "./utils";

export interface SheetQuestion {
  label: string;
  /** The question as it was asked. */
  prompt: string;
  /** What they said, or null when it was never answered. */
  answer: string | null;
  /** The plain line the calculator shows under a chosen answer. */
  note: string | null;
  /** This area came back covered: there is nothing to price. */
  covered: boolean;
  /** A "not sure" answer, priced at an assumed band and labelled as one. */
  estimate: boolean;
  /** A month, low and high. Null when there is no figure to show. */
  low: number | null;
  high: number | null;
}

export interface CalculatorSheet {
  business: { name: string; city: string | null };
  /** Their two numbers. A null value was never given. */
  numbers: { label: string; value: number | null; money: boolean }[];
  questions: SheetQuestion[];
  /** Anything else they raised themselves, with its figure. */
  others: { label: string; low: number; high: number }[];
  /** Both numbers were given. Without them no figure is shown anywhere. */
  priced: boolean;
  totalLow: number;
  totalHigh: number;
  annualLow: number;
  annualHigh: number;
}

export interface CalculatorSheetSource {
  business: { name: string; city: string | null; address?: string | null };
  monthlyEnquiries: number | null;
  avgJobValue: number | null;
  /** LeakAssessment.computed — the frozen ComputedAssessment. */
  computed: unknown;
}

export function buildCalculatorSheet(src: CalculatorSheetSource): CalculatorSheet | null {
  const computed = readComputed(src.computed);
  if (!computed) return null;
  const priced = computed.ready === true;
  const ledger = shownLedger(computed);
  const given: Record<string, number | null> = {
    monthlyEnquiries: src.monthlyEnquiries,
    avgJobValue: src.avgJobValue,
  };

  return {
    business: { name: src.business.name, city: displayCity(src.business.city, src.business.address) },
    numbers: SIZING.map((q) => ({ label: q.label, value: given[q.id] ?? null, money: q.id === "avgJobValue" })),
    questions: ledger.rows.map((row) => {
      const shown = priced && !row.clean && row.monthlyLow !== null && row.monthlyHigh !== null;
      return {
        label: row.label,
        prompt: QUESTIONS.find((q) => q.id === row.id)?.prompt ?? row.label,
        answer: row.answerText,
        note: row.answerText !== null ? row.consequence : null,
        covered: row.answerText !== null && row.clean,
        estimate: shown && row.assumed,
        low: shown ? row.monthlyLow : null,
        high: shown ? row.monthlyHigh : null,
      };
    }),
    others: priced
      ? ledger.customRows
          .filter((r) => r.monthlyLow !== null && r.monthlyHigh !== null && r.label.trim().length > 0)
          .map((r) => ({ label: r.label.trim(), low: r.monthlyLow as number, high: r.monthlyHigh as number }))
      : [],
    priced,
    totalLow: ledger.totalLow,
    totalHigh: ledger.totalHigh,
    annualLow: ledger.annualLow,
    annualHigh: ledger.annualHigh,
  };
}
