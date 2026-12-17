"use client";

// The leak calculator, as a page, per business.
//
// THIS PAGE IS SCREEN-SHARED TO THE PROSPECT, at 1280x720. Every label and every
// line is written for their eyes: no operator instructions, no coaching text, no
// severity language. The two numbers and question 1 fit on that screen without
// scrolling, and the type is sized to survive Zoom's compression.
//
// It looks like reclaimedhq.net/scan, not like the dashboard. The styles live in
// this file, under .calc, so neither the dashboard's theme nor the offer page's
// can reach it, and so the downloadable file carries them.
//
// The maths lives in src/lib/leak-calculator.ts and is computed live here while
// the answers come in. Saving re-runs the same function on the server and freezes
// the result — that frozen figure is what the offer page and the Diagnosis read,
// so the number a client is shown on the call is the number in their documents.
//
// MONEY IS "$" HERE, not "CAD $". This page is the one exception to the money law
// in leak-calculator.ts; the offer page and the documents still carry the marker.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { offerPath, offerShareUrl, SHARE_URL_UNSET } from "@/lib/share-link";
import {
  CUSTOM_IMPACT_OPTIONS,
  CUSTOM_ROW_COUNT,
  EMERGENCY_JOB_MULTIPLIER,
  EMERGENCY_SHARE,
  MIN_PRICED_ROW_CAD,
  WASTED_TRIP_CAD,
  computeAssessment,
  emptyInputs,
  money,
  rangeText,
  type CalculatorInputs,
  type ComputedAssessment,
  type ComputedRow,
  type CustomRowInput,
} from "@/lib/leak-calculator";
import { QUESTIONS, SIZING } from "@/lib/workflow-catalogue";
import { displayCity } from "@/lib/utils";
import { MARK } from "./mark";
import { keepCalculatorInputs, readCalculatorFile, type CalculatorFileData } from "@/lib/calculator-file";

// This page is also the file he can download: scripts/build-calculator-file.ts
// bundles it with this switched on. There is no server behind the file, so the
// controls that need one (save, the offer link) are not in it. In the app it is
// always off.
const AS_FILE = process.env.NEXT_PUBLIC_CALCULATOR_FILE === "1";

// reclaimedhq.net's own values: the page is built to sit beside /scan and look
// like the same product, so nothing in here is a near match. Copied from the
// site's globals.css, tailwind.config.ts and ScanStepper.tsx.
//   Radii: 9999px, 28px (the card), 18px (answers, inputs, total, the how box).
//   Capitals: .eyebrow only. One typeface.
//   Money is the one exception: red for what they are losing (the site's own
//   --critical), green for covered. Gold stays for what can be clicked.
//   Depth is shadow and tint; a box never gets a border.
const CSS = `
.calc{color-scheme:light;
  --bg:251 250 247;--surface:255 255 255;--surface-2:244 242 236;--panel-2:236 233 224;
  --ink:26 24 20;--muted:107 102 89;--accent:140 111 56;--accent-text:126 98 41;--accent-tint:242 236 221;--border:231 227 216;--loss:168 68 59;--clean:47 107 74;
  min-height:100vh;display:flex;flex-direction:column;background:rgb(var(--bg));color:rgb(var(--ink));
  font-family:var(--font-jakarta,"Plus Jakarta Sans"),system-ui,sans-serif;font-size:16px;font-weight:500;line-height:1.5;
  -webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;font-variant-numeric:tabular-nums}
.calc *{box-sizing:border-box;margin:0}
.calc h1,.calc h2{font-weight:600;letter-spacing:-.03em;line-height:1.05;text-wrap:balance}
.calc button,.calc input{font:inherit;color:inherit}
.calc .loading{margin:auto;color:rgb(var(--muted))}

.calc .wrap{flex:1;width:100%;max-width:1100px;margin:0 auto;padding:32px 20px}
.calc .card{background:rgb(var(--surface));border-radius:28px;padding:24px;
  box-shadow:0 0 0 1px rgba(26,24,20,.04),0 1px 2px rgba(26,24,20,.04),0 12px 32px rgba(26,24,20,.07)}

.calc .head{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;margin-bottom:10px}
.calc .head h1{margin-top:4px;font-size:24px}
.calc .brand{display:flex;align-items:center;gap:9px;font-size:17px;font-weight:700;letter-spacing:-.02em;line-height:1.4;white-space:nowrap}
.calc .brand i{flex:none;width:28px;height:20px;background:currentColor;--mark:url(${MARK}) center/contain no-repeat;-webkit-mask:var(--mark);mask:var(--mark)}

.calc .eyebrow{color:rgb(var(--accent-text));font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.1em}
.calc .q-title{margin-top:12px;max-width:24ch;font-size:24px}
.calc .label{font-size:13px;font-weight:700;line-height:1.4;color:rgb(var(--muted))}
.calc .text-link{background:none;border:0;padding:0;cursor:pointer;font-size:13.5px;font-weight:700;color:rgb(var(--muted));text-decoration:none;transition:color .15s cubic-bezier(.4,0,.2,1)}
.calc .text-link:hover{color:rgb(var(--ink))}

.calc .answers{display:grid;gap:10px;max-width:640px;margin-top:28px}
.calc .answer{display:flex;align-items:flex-start;gap:12px;width:100%;border:0;cursor:pointer;text-align:left;background:rgb(var(--surface));
  border-radius:18px;padding:16px 18px;font-size:15px;line-height:1.375;box-shadow:0 0 0 1px rgb(var(--ink) / .07);transition:all .15s cubic-bezier(.4,0,.2,1)}
.calc .answer:hover{transform:translateY(-1px);box-shadow:0 0 0 1px rgb(var(--accent) / .5),0 8px 20px rgb(var(--ink) / .07)}
.calc .answer[aria-pressed=true]{background:rgb(var(--accent-tint));box-shadow:0 0 0 2px rgb(var(--accent));transform:none}
.calc .key,.calc .row-num{flex:none;display:grid;place-items:center;width:22px;height:22px;border-radius:9999px;font-size:11px;font-weight:700;font-style:normal}
.calc .key{margin-top:1px;background:rgb(var(--surface-2));color:rgb(var(--muted))}
.calc .answer[aria-pressed=true] .key{background:rgb(var(--accent));color:rgb(var(--surface))}
.calc :is(button,a):focus-visible{outline:2px solid rgb(var(--accent));outline-offset:2px}

.calc .row-num{background:rgb(var(--ink) / .07);color:rgb(var(--muted))}
.calc .row-num.is-current{background:none;color:rgb(var(--accent-text));box-shadow:inset 0 0 0 2px rgb(var(--accent))}
.calc .row-num.is-done{background:rgb(var(--accent));color:rgb(var(--surface))}

.calc .nums{display:grid;gap:16px}
.calc .nums .label,.calc .pcts .label{display:block;margin-bottom:6px}
.calc .field{display:flex;align-items:center;gap:6px;height:52px;padding:0 18px;background:rgb(var(--surface));border-radius:18px;box-shadow:0 0 0 1px rgb(var(--ink) / .07);cursor:text}
.calc .field:focus-within{box-shadow:0 0 0 2px rgb(var(--accent))}
.calc .field .prefix{color:rgb(var(--muted));font-weight:600}
.calc .field input{flex:1;min-width:0;width:100%;padding:0;border:0;outline:0;background:none;font-size:17px;font-weight:600;color:rgb(var(--ink));font-variant-numeric:tabular-nums}
.calc .field input::placeholder{color:rgb(var(--muted));opacity:.75}

.calc .row{display:grid;gap:12px 24px;padding:28px 0;border-top:1px solid rgb(var(--ink) / .08)}
.calc .nums+.row{border-top:0;padding-top:12px}
.calc .row-name{display:flex;align-items:center;gap:10px}
.calc .leak-why{min-height:19px;margin-top:7px;font-size:13.5px;line-height:1.375;color:rgb(var(--muted))}
.calc .leak-amount{display:block;white-space:nowrap;font-size:19px;font-weight:700;letter-spacing:-.03em;line-height:22px;color:rgb(var(--loss))}
.calc .leak-covered{font-size:13.5px;font-weight:700;line-height:22px;color:rgb(var(--clean))}
.calc .tag{display:inline-block;margin-right:8px;padding:1px 10px;border-radius:9999px;background:rgb(var(--accent-tint));color:rgb(var(--accent-text))}
.calc .other{display:flex;align-items:center;gap:18px;max-width:640px;margin-top:12px}
.calc .other .field{flex:1}
.calc .other+.answers{margin-top:10px}

.calc .more{display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px 24px;padding-top:24px;border-top:1px solid rgb(var(--ink) / .08)}
.calc .how{margin-top:16px;padding:20px;background:rgb(var(--surface-2));border-radius:18px;font-size:13.5px;line-height:1.625;color:rgb(var(--muted))}
.calc .how p+p{margin-top:8px}
.calc .pcts{display:grid;gap:16px;margin:20px 0}
.calc .pcts .field{width:120px}
.calc .how ul{padding-left:18px;list-style:disc}
.calc .foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:10px 24px;margin-top:24px}

.calc .total-bar{position:sticky;bottom:16px;width:calc(100% - 40px);max-width:1100px;margin:0 auto 16px;display:flex;align-items:center;justify-content:space-between;gap:16px;
  min-height:66px;padding:9px 22px;background:rgb(var(--surface));border-radius:18px;box-shadow:0 24px 50px rgba(26,24,20,.16),0 2px 6px rgba(26,24,20,.06)}
.calc .total-amount{font-weight:700;font-size:28px;line-height:1;letter-spacing:-.02em;white-space:nowrap}
.calc .total-amount.is-loss{color:rgb(var(--loss))}
.calc .total-amount.is-clean{color:rgb(var(--clean))}
.calc .totals{flex:1;display:grid;grid-template-columns:auto auto;justify-content:space-between;align-items:center;gap:2px 16px}
.calc .totals>:nth-child(even){justify-self:end}
.calc .total-year{font-weight:700;font-size:17px;line-height:18px;letter-spacing:-.02em;white-space:nowrap;color:rgb(var(--muted))}
.calc .start{font-size:17px;font-weight:600;line-height:28px}

@media (min-width:640px){
  .calc .wrap{padding:48px 32px}
  .calc .card{padding:36px}
  .calc .nums{grid-template-columns:1fr 1fr}
  .calc .pcts{grid-template-columns:repeat(3,1fr)}
  .calc .q-title{font-size:32px}
  .calc .row{grid-template-columns:minmax(0,1fr) auto}
  .calc .result{text-align:right}
}
@media (max-width:639px){
  .calc .total-amount{font-size:24px}
}
`;

/** Custom rows in use: everything up to the last one with something in it. */
const usedRows = (rows: CustomRowInput[]) =>
  rows.reduce((n, r, i) => (r.label || r.jobsPerMonth ? i + 1 : n), 0);

/** The method sentence as this page writes it: a plain "$", and the tag's name. */
const methodText = (derivation: string) =>
  derivation.replace(/CAD (?=\$)/g, "").replace("marked assumed:", "marked Estimate:").replace(" — ", ": ");

export default function CalculatorPage() {
  const params = useParams<{ id: string }>();
  const businessId = params.id;

  const [inputs, setInputs] = useState<CalculatorInputs>(() => emptyInputs());
  const [others, setOthers] = useState(0);
  const [showHow, setShowHow] = useState(false);
  const [businessName, setBusinessName] = useState("");
  const [city, setCity] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  // Share id of this assessment. Null until the first save — there is no
  // client link to copy before there is a saved assessment to link to.
  const [publicId, setPublicId] = useState<string | null>(null);
  const dirty = useRef(false);
  const file = useRef<CalculatorFileData | null>(null);
  const bar = useRef<HTMLDivElement>(null);

  // Live figure while typing. Saving re-runs the identical function server-side.
  const computed: ComputedAssessment = useMemo(() => computeAssessment(inputs), [inputs]);

  useEffect(() => {
    const open = (next: CalculatorInputs, name: string, where: string) => {
      setInputs(next);
      setOthers(usedRows(next.customRows));
      setBusinessName(name);
      setCity(where);
    };
    if (AS_FILE) {
      const data = (file.current = readCalculatorFile());
      if (data) open(data.inputs, data.name, data.city);
      setLoading(false);
      return;
    }
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`/api/leak-assessment/${businessId}`, { cache: "no-store" });
        if (!res.ok || !alive) return;
        const data = await res.json();
        if (!alive) return;
        // The real city — a manual add used to store the province and postal
        // code ("ON M5V 1K4") there, and this header is on the prospect's screen.
        open(data.inputs, data.business?.name ?? "", displayCity(data.business?.city, data.business?.address) ?? "");
        setSavedAt(data.savedAt ?? null);
        setPublicId(data.publicId ?? null);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [businessId]);

  const patch = useCallback((next: Partial<CalculatorInputs>) => {
    dirty.current = true;
    setInputs((prev) => ({ ...prev, ...next }));
  }, []);

  const save = useCallback(async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/leak-assessment/${businessId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(inputs),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Could not save");
        return;
      }
      dirty.current = false;
      setSavedAt(data.savedAt ?? new Date().toISOString());
      if (data.publicId) setPublicId(data.publicId);
      // NO TOAST ON SUCCESS. Saving is automatic and debounced, so this fired on
      // every pause in typing — during a call, in front of the prospect — to
      // repeat what the line at the foot of the page already states. Failures
      // still toast: those are the ones worth interrupting for.
    } catch {
      toast.error("Could not save");
    } finally {
      setSaving(false);
    }
  }, [businessId, inputs]);

  // Autosave, quietly, a beat after typing stops — a figure changed on a call
  // and then lost because nobody pressed a button is the whole problem this page
  // was built to end.
  useEffect(() => {
    if (loading || !dirty.current) return;
    if (AS_FILE) {
      if (file.current) keepCalculatorInputs(file.current, inputs);
      return;
    }
    const t = setTimeout(() => { void save(); }, 1200);
    return () => clearTimeout(t);
  }, [inputs, loading, save]);

  // A row that is half under the total when it is clicked moves clear of it, so
  // the answer and the line it produces are both on screen.
  const clearOfBar = (el: HTMLElement) => {
    const row = el.closest(".row");
    if (!row || !bar.current) return;
    const hidden = row.getBoundingClientRect().bottom - bar.current.getBoundingClientRect().top;
    if (hidden > 0) window.scrollBy({ top: hidden + 4, behavior: "smooth" });
  };

  const setOther = (i: number, next: Partial<CustomRowInput>) =>
    patch({ customRows: inputs.customRows.map((r, j) => (j === i ? { ...r, ...next } : r)) });

  // The sheet always holds CUSTOM_ROW_COUNT rows, so taking one off moves the
  // rest up and leaves a blank at the end.
  const removeOther = (i: number) => {
    patch({ customRows: [...inputs.customRows.filter((_, j) => j !== i), { label: "", jobsPerMonth: 0 }] });
    setOthers((n) => n - 1);
  };

  const styles = <style dangerouslySetInnerHTML={{ __html: CSS }} />;

  if (loading) {
    return (
      <div className="calc">
        {styles}
        <p className="loading">Loading…</p>
      </div>
    );
  }

  const current = QUESTIONS.findIndex((q) => (inputs.answers[q.id] ?? null) === null);

  return (
    <div className="calc">
      {styles}

      <main className="wrap">
        <header className="head">
          <div>
            <p className="label">{[businessName, city].filter(Boolean).join(" · ")}</p>
            <h1>Where the leads are going</h1>
          </div>
          <p className="brand"><i aria-hidden="true" />ReclaimedHQ</p>
        </header>

        <div className="card">
          {/* ASKED FIRST. Every figure below is built from these two, and with
              either one blank nothing anywhere is priced. */}
          <div className="nums">
            {SIZING.map((q) => (
              <NumberField
                key={q.id}
                label={q.label}
                value={inputs[q.id]}
                onChange={(n) => patch({ [q.id]: n })}
                placeholder={q.placeholder}
                money={q.id === "avgJobValue"}
              />
            ))}
          </div>

          {QUESTIONS.map((q, i) => {
            const row = computed.rows[i];
            const done = row.answerText !== null;
            return (
              <section key={q.id} className="row">
                <div>
                  <div className="row-name">
                    <i className={`row-num${done ? " is-done" : i === current ? " is-current" : ""}`}>{done ? "✓" : i + 1}</i>
                    <p className="eyebrow">{q.label}</p>
                  </div>
                  <h2 className="q-title">{q.prompt}</h2>
                  <Options
                    label={q.label}
                    options={q.options.map((o, j) => ({ value: j, text: o.text }))}
                    value={inputs.answers[q.id] ?? null}
                    onPick={(v, el) => {
                      patch({ answers: { ...inputs.answers, [q.id]: v } });
                      clearOfBar(el);
                    }}
                  />
                  <p className="leak-why">{row.consequence}</p>
                </div>
                <Amount row={row} />
              </section>
            );
          })}

          {inputs.customRows.slice(0, others).map((row, i) => (
            <section key={i} className="row">
              <div>
                <p className="eyebrow">Something else</p>
                <div className="other">
                  <div className="field">
                    <input
                      type="text"
                      value={row.label}
                      onChange={(e) => setOther(i, { label: e.target.value })}
                      placeholder="What else is costing you jobs?"
                      aria-label="What else is costing you jobs?"
                      maxLength={120}
                      autoFocus={!row.label && !row.jobsPerMonth}
                    />
                  </div>
                  <button type="button" className="text-link" onClick={() => removeOther(i)}>Remove</button>
                </div>
                <Options
                  label="Rough impact"
                  options={CUSTOM_IMPACT_OPTIONS.filter((o) => o.value > 0).map((o) => ({ value: o.value, text: o.label }))}
                  value={row.jobsPerMonth || null}
                  onPick={(v, el) => {
                    setOther(i, { jobsPerMonth: v ?? 0 });
                    clearOfBar(el);
                  }}
                />
              </div>
              <Amount row={computed.customRows[i]} />
            </section>
          ))}

          <div className="more">
            <button type="button" className="text-link" aria-expanded={showHow} onClick={() => setShowHow((v) => !v)}>
              How this is worked out
            </button>
            {others < CUSTOM_ROW_COUNT && (
              <button type="button" className="text-link" onClick={() => setOthers((n) => n + 1)}>
                + Add something else
              </button>
            )}
          </div>

          {showHow && (
            <div className="how">
              <p>{methodText(computed.derivation)}</p>
              {computed.capped && <p>The revenue cap is on, so this total is scaled back to stay believable.</p>}
              <div className="pcts">
                <NumberField label="Close rate: enquiries you win" value={inputs.closeRatePct} onChange={(n) => patch({ closeRatePct: n! })} percent />
                <NumberField label="Overlap: trim for double counting" value={inputs.overlapPct} onChange={(n) => patch({ overlapPct: n! })} percent />
                <NumberField label="Revenue cap: share of monthly sales" value={inputs.capPct} onChange={(n) => patch({ capPct: n! })} percent />
              </div>
              <ul>
                <li>About {Math.round(EMERGENCY_SHARE * 100)}% of after-hours enquiries are counted as emergencies, priced at {EMERGENCY_JOB_MULTIPLIER}x a routine job.</li>
                <li>Every no-show also counts {money(WASTED_TRIP_CAD)} for the wasted trip.</li>
                <li>Any row under {money(MIN_PRICED_ROW_CAD)} a month is left unpriced.</li>
                <li>If the low end of the total would pass the revenue cap, every row is scaled back until it fits.</li>
                <li>These are estimates, which is why they&apos;re shown as ranges.</li>
              </ul>
            </div>
          )}
        </div>

        {!AS_FILE && (
          <div className="foot">
            <span className="label">{savedAt ? `Saved ${new Date(savedAt).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" })}` : "Saves as you answer"}</span>
            <button type="button" className="text-link" onClick={() => void save()} disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </button>
            <ShareControls publicId={publicId} />
          </div>
        )}
      </main>

      {/* Sticky, not fixed: at the end of the page it sits below the content
          instead of on top of it. */}
      <div className="total-bar" ref={bar}>
        {computed.ready ? (
          <div className="totals">
            <span className="label">Leaking per month</span>
            <span className={`total-amount${computed.totalHigh > 0 ? " is-loss" : computed.allClean ? " is-clean" : ""}`}>
              {computed.totalHigh > 0 ? rangeText(computed.totalLow, computed.totalHigh) : money(0)}
            </span>
            <span className="label">Leaking per year</span>
            <span className="total-year">
              {computed.totalHigh > 0 ? `≈ ${rangeText(computed.annualLow, computed.annualHigh)}` : money(0)}
            </span>
          </div>
        ) : (
          <span className="start">Add your two numbers to start</span>
        )}
      </div>
    </div>
  );
}

/** Every option on show at once, the way /scan asks. Clicking the chosen one
 *  again clears it. */
function Options({ label, options, value, onPick }: {
  label: string;
  options: { value: number; text: string }[];
  value: number | null;
  onPick: (value: number | null, el: HTMLElement) => void;
}) {
  return (
    <div className="answers" role="group" aria-label={label}>
      {options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          className="answer"
          aria-pressed={value === o.value}
          onClick={(e) => {
            onPick(value === o.value ? null : o.value, e.currentTarget);
            // The focus ring is for the keyboard. Left on after a mouse click, it
            // makes an answer that was just cleared look half selected.
            if (e.detail > 0) e.currentTarget.blur();
          }}
        >
          <i className="key" aria-hidden="true">{"ABCDE"[i]}</i>
          {o.text}
        </button>
      ))}
    </div>
  );
}

/** A whole number in a text box: no spinner arrows, and scrolling over it can't
 *  change it. Thousands get their comma. A percent can't be left empty; it goes
 *  back to what it was. */
function NumberField({ label, value, onChange, placeholder, money: isMoney, percent }: {
  label: string;
  value: number | null;
  onChange: (n: number | null) => void;
  placeholder?: string;
  money?: boolean;
  percent?: boolean;
}) {
  const [blank, setBlank] = useState(false);
  const el = useRef<HTMLInputElement>(null);
  // Separators come and go while typing, so the cursor is kept by how many
  // digits are to its left. Otherwise it would jump to the end on every key.
  const digitsLeft = useRef<number | null>(null);
  const text = blank || value === null ? "" : value.toLocaleString("en-CA");

  useLayoutEffect(() => {
    if (digitsLeft.current === null || !el.current) return;
    let at = 0;
    for (let n = digitsLeft.current; n > 0 && at < text.length; at++) if (/\d/.test(text[at])) n--;
    el.current.setSelectionRange(at, at);
    digitsLeft.current = null;
  });

  return (
    <label>
      <span className="label">{label}</span>
      <span className="field">
        {isMoney && text && <span className="prefix">$</span>}
        <input
          ref={el}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={text}
          placeholder={placeholder}
          onChange={(e) => {
            const raw = e.target.value;
            // Anything past a decimal point is cents, not more digits.
            const digits = raw.split(".")[0].replace(/\D/g, "").slice(0, percent ? 3 : 7);
            digitsLeft.current = raw.slice(0, e.target.selectionStart ?? raw.length).replace(/\D/g, "").length;
            setBlank(digits === "");
            if (digits !== "") onChange(percent ? Math.min(100, Number(digits)) : Number(digits));
            else if (!percent) onChange(null);
          }}
          onBlur={() => setBlank(false)}
        />
        {percent && <span className="prefix">%</span>}
      </span>
    </label>
  );
}

/** The figure beside a row. Covered is an answer, not a zero; a row with nothing
 *  to say yet says nothing. */
function Amount({ row }: { row: ComputedRow }) {
  if (row.clean) return <p className="result leak-covered">✓ Covered</p>;
  if (row.monthlyLow === null || row.monthlyHigh === null) return <div className="result" />;
  return (
    <div className="result">
      <span className="leak-amount">{rangeText(row.monthlyLow, row.monthlyHigh)}</span>
      {row.assumed && <span className="label tag">Estimate</span>}
      <span className="label">per month</span>
    </div>
  );
}

/** The client link. THIS IS THE WHOLE PUBLISH STEP: saving the calculator is
 *  what creates the offer page, so there is no "generate" and no editor — one
 *  button that copies the URL and one that opens it.
 *
 *  Hidden entirely before the first save. A copy button that yields a link to
 *  nothing is worse than no button, because it looks like it worked.
 *
 *  If no public host is configured the copy REFUSES and names the variable, for
 *  the reason in src/lib/share-link.ts: a localhost URL is indistinguishable
 *  from a working one until it is already in a client's inbox. */
function ShareControls({ publicId }: { publicId: string | null }) {
  if (!publicId) return null;
  const shareUrl = offerShareUrl(publicId);
  const copy = () => {
    if (!shareUrl) {
      toast.error(SHARE_URL_UNSET);
      return;
    }
    navigator.clipboard.writeText(shareUrl);
    toast.success("Client link copied");
  };
  return (
    <>
      <button type="button" className="text-link" onClick={copy}>Copy client link</button>
      <a className="text-link" href={offerPath(publicId)} target="_blank" rel="noopener noreferrer">Open offer page</a>
    </>
  );
}
