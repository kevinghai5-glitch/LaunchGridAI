// The calculator as one file he can keep: double-click it and it opens, filled in
// for that business, with the maths working and no server behind it.
//
// It is NOT a second calculator. scripts/build-calculator-file.ts bundles the
// calculator page itself into public/calculator-file.html, blank; the Library's
// Download button drops one business's answers into that and saves it. Two
// calculators would sooner or later quote one client two different numbers.

import type { CalculatorInputs } from "./leak-calculator";

/** Everything the file knows about a business. Whoever he gives it to can read
 *  this, so it holds only what the page already shows. */
export interface CalculatorFileData {
  name: string;
  city: string;
  inputs: CalculatorInputs;
  /** When it was downloaded. Keeps one file's later edits apart from another's. */
  madeAt: string;
}

export const CALCULATOR_FILE_PATH = "/calculator-file.html";
const DATA_ID = "calculator-data";
export const EMPTY_DATA_TAG = `<script id="${DATA_ID}" type="application/json">null</script>`;
export const BLANK_TITLE = "<title>Calculator</title>";

/** The blank file, filled in for one business. */
export function fillCalculatorFile(template: string, data: CalculatorFileData): string {
  if (!template.includes(EMPTY_DATA_TAG) || !template.includes(BLANK_TITLE)) {
    throw new Error("The blank calculator file is missing its data slot");
  }
  // "<" escaped so a name can never close the script tag. Replacer functions, so
  // a "$" in a name is never read as a pattern.
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  const title = `${data.name} · Calculator`.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return template
    .replace(EMPTY_DATA_TAG, () => EMPTY_DATA_TAG.replace("null", () => json))
    .replace(BLANK_TITLE, () => `<title>${title}</title>`);
}

/** "Crangle Law Firm - Calculator.html", minus anything a file system refuses. */
export function calculatorFileName(name: string): string {
  const safe = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim();
  return `${safe || "ReclaimedHQ"} - Calculator.html`;
}

// ── Inside the file ─────────────────────────────────────────────────────────

const keyFor = (d: CalculatorFileData) => `calculator:${d.name}:${d.madeAt}`;

/** What was downloaded, plus anything changed in this file since. */
export function readCalculatorFile(): CalculatorFileData | null {
  const data = JSON.parse(document.getElementById(DATA_ID)?.textContent ?? "null") as CalculatorFileData | null;
  if (!data) return null;
  try {
    const kept = localStorage.getItem(keyFor(data));
    if (kept) return { ...data, inputs: JSON.parse(kept) as CalculatorInputs };
  } catch {
    // Storage is off for local files in this browser: start from the download.
  }
  return data;
}

/** Survive a refresh. Nothing leaves the computer. */
export function keepCalculatorInputs(data: CalculatorFileData, inputs: CalculatorInputs): void {
  try {
    localStorage.setItem(keyFor(data), JSON.stringify(inputs));
  } catch {
    // Same as above: the answers simply last as long as the tab does.
  }
}
