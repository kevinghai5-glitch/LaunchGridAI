// The saved calculator, as the client reads it: a second document on the same
// sheet of paper as the offer. The two numbers they gave, each question with
// what they answered, what each one is costing a month, and the total.
//
// It is a picture of the calculator, not the calculator: nothing on it can be
// changed, and nothing is worked out here (src/lib/calculator-sheet.ts reads
// every figure off the saved computation). The headings and labels are the
// calculator's own, so it reads as the screen they were shown on the call.
//
// Money is written "$1,400", the way the calculator and the offer write it.

// Next does not need this import; the offline verifier does (see ClientOffer.tsx).
import React from "react";
import { money } from "@/lib/leak-calculator";
import type { CalculatorSheet, SheetQuestion } from "@/lib/calculator-sheet";
import { ClientSheet } from "./ClientOffer";

const range = (low: number, high: number): string => (low === high ? money(low) : `${money(low)} to ${money(high)}`);

export function ClientCalculator({ sheet, tools }: { sheet: CalculatorSheet; tools?: React.ReactNode }) {
  return (
    <ClientSheet tools={tools} heading="Where the leads are going">
      <div className="lgp-answers">
      <p className="lgp-whose">{[sheet.business.name, sheet.business.city].filter(Boolean).join(" · ")}</p>

      <dl className="lgp-nums">
        {sheet.numbers.map((n) => (
          <div key={n.label}>
            <dt>{n.label}</dt>
            <dd>{n.value === null ? "Not given" : n.money ? money(n.value) : n.value.toLocaleString("en-CA")}</dd>
          </div>
        ))}
      </dl>

      <ol className="lgp-qs">
        {sheet.questions.map((q, i) => (
          <li key={q.label} className="lgp-q">
            <div>
              <p className="lgp-q-label">
                {i + 1}. {q.label}
              </p>
              <p>{q.prompt}</p>
              <p className={q.answer === null ? "lgp-q-answer is-blank" : "lgp-q-answer"}>{q.answer ?? "Not answered"}</p>
              {q.note ? <p className="lgp-fine">{q.note}</p> : null}
            </div>
            <Figure q={q} />
          </li>
        ))}
        {sheet.others.map((o) => (
          <li key={o.label} className="lgp-q">
            <div>
              <p className="lgp-q-label">Something else</p>
              <p className="lgp-q-answer">{o.label}</p>
            </div>
            <div className="lgp-q-side">
              <p className="lgp-q-fig">{range(o.low, o.high)}</p>
              <p className="lgp-fine">a month</p>
            </div>
          </li>
        ))}
      </ol>

      {sheet.priced ? (
        <div className="lgp-sum">
          <p>
            <span>Leaking per month</span>
            <span className="lgp-sum-fig">{sheet.totalHigh > 0 ? range(sheet.totalLow, sheet.totalHigh) : money(0)}</span>
          </p>
          {sheet.totalHigh > 0 ? (
            <p>
              <span>Leaking per year</span>
              <span>About {range(sheet.annualLow, sheet.annualHigh)}</span>
            </p>
          ) : null}
        </div>
      ) : null}
      </div>
    </ClientSheet>
  );
}

/** The figure beside a question. Covered is an answer, not a zero; a question
 *  with nothing to say says nothing. */
function Figure({ q }: { q: SheetQuestion }) {
  if (q.covered) {
    return (
      <div className="lgp-q-side">
        <p className="lgp-q-fig is-good">Covered</p>
      </div>
    );
  }
  if (q.low === null || q.high === null) return null;
  return (
    <div className="lgp-q-side">
      <p className="lgp-q-fig">{range(q.low, q.high)}</p>
      <p className="lgp-fine">{q.estimate ? "a month, estimate" : "a month"}</p>
    </div>
  );
}
