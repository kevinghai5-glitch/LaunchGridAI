// PHASE 2 PROOF — the generated proposal is gone, and what replaced it is
// assembled rather than written.
//
//   node_modules/.bin/tsx scripts/verify-offer-page.ts
//   npm run verify:offer
//
// Every check prints its inputs before it asserts. Exits 1 if any fails.
//
// WHAT THIS FILE PROTECTS, in one sentence each:
//
//   A. The generator is DELETED — route, prompt, defaults, builder, list, CRUD.
//   B. Nothing was HARD-deleted — the Proposal model and its rows survive.
//   C. The offer is ASSEMBLED — same input, same page, no model in the path.
//   D. The frozen calculator is never RECOMPUTED at render.
//   E. The two closing links FAIL CLOSED — never a dead button, never a
//      placeholder a client can read; the operator's pre-send check says what
//      is missing instead.
//   F. A localhost URL can never be handed to a client as a share link.
//   G. The nine always-installed workflows can never appear as omitted.
//   N. The agreement link is PER CLIENT — his own https link, else the env
//      default, else no button — and the pre-send check agrees, env set or not.
//
// The money law on this page lives in verify-phase4 sections H and J — it is a
// law about every prospect-facing surface, not about this one page, so it stays
// where the other surfaces are checked rather than being copied here.

import { spawnSync } from "child_process";
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { buildClientOffer, readComputed } from "../src/lib/client-offer";
import { ClientOffer } from "../src/components/client/ClientOffer";
import { computeAssessment, emptyInputs } from "../src/lib/leak-calculator";
import { QUESTIONS as LEAKS, WORKFLOWS } from "../src/lib/workflow-catalogue";
import { DECIDABLE_WORKFLOWS, ALWAYS_INSTALLED_COUNT } from "../src/lib/build-decisions";
import {
  AGREEMENT_UNSET,
  offerPath,
  offerShareUrl,
  preSendProblems,
  resolveAgreementUrl,
  SHARE_URL_UNSET,
} from "../src/lib/share-link";
import {
  AGREEMENT_URL,
  AGREEMENT_URL_ENV_VAR,
  APP_URL,
  APP_URL_IS_LOCAL,
  ASSET_PACKS_ENABLED,
  DEMO_PATH,
  LIVE_URL,
  MONTHLY_RETAINER_CAD,
  PAYMENT_URL,
  PAYMENT_URL_ENV_VAR,
  PUBLIC_BASE_URL,
  SETUP_FEE_CAD,
} from "../src/lib/constants";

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
const gone = (p: string): boolean => !existsSync(join(ROOT, p));
/** Strip comments before an absence scan: a file must not pass a check on the
 *  strength of its own documentation saying the thing used to be there. */
const strip = (s: string): string =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

const PROSPECT = { name: "Harbourline Air", industry: "HVAC", city: "Dartmouth", agreementUrl: null };

/** A worst-answers assessment, computed by the shipped model. */
function assessment(worst: boolean) {
  const inputs = emptyInputs();
  inputs.monthlyEnquiries = 45;
  inputs.avgJobValue = 850;
  for (const leak of LEAKS) inputs.answers[leak.id] = worst ? leak.options.length - 1 : 0;
  return computeAssessment(inputs);
}
function offerFor(worst: boolean, toggles: unknown = {}) {
  return buildClientOffer({ business: PROSPECT, computed: assessment(worst), workflowToggles: toggles });
}
const render = (o: NonNullable<ReturnType<typeof buildClientOffer>>): string =>
  renderToStaticMarkup(createElement(ClientOffer, { offer: o }));

// Section N runs THIS file again in a child process with the agreement env var
// set, then unset, so both branches are proven whatever this machine's env is.
// In that mode it prints what one client would get for each stored value, and
// stops before the sections below.
const OWN_AGREEMENT = "https://sign.example/harbourline-air";
const STORED = [OWN_AGREEMENT, "", "   ", null, "http://sign.example/harbourline-air"];
if (process.argv.includes("--agreement-probe")) {
  const rows = STORED.map((agreementUrl) => {
    const o = buildClientOffer({ business: { ...PROSPECT, agreementUrl }, computed: assessment(true), workflowToggles: {} })!;
    const html = render(o);
    return {
      stored: agreementUrl,
      href: o.agreement?.href ?? null,
      hrefs: Array.from(html.matchAll(/<a[^>]+href="([^"]*)"/g)).map((m) => m[1]),
      signs: /Sign the agreement/.test(html),
      placeholder: /LINK NOT SET|not set/i.test(html.replace(/<[^>]+>/g, " ")) || /NEXT_PUBLIC_/.test(html),
      problems: preSendProblems(agreementUrl),
    };
  });
  console.log(JSON.stringify({ env: AGREEMENT_URL ?? null, rows }));
  process.exit(0);
}

// ── A · The generator is deleted, not disabled ──────────────────────────────
for (const p of [
  "src/app/api/generate/proposal/route.ts",
  "src/lib/proposal-defaults.ts",
  "src/app/(dashboard)/proposals/new/page.tsx",
  "src/app/(dashboard)/proposals/page.tsx",
  "src/app/(dashboard)/proposals/[id]/page.tsx",
  "src/app/api/proposals/route.ts",
  "src/app/api/proposals/[id]/route.ts",
  "src/components/proposals/PublicProposal.tsx",
]) {
  check(`A1 deleted: ${p}`, gone(p));
}
// And nothing links at the routes that are gone. A broken href is invisible to
// the compiler and shows up as a 404 in front of a client.
{
  const offenders: string[] = [];
  for (const rel of [
    "src/middleware.ts",
    "src/components/dashboard/Sidebar.tsx",
    "src/components/dashboard/CommandPalette.tsx",
    "src/app/(dashboard)/library/page.tsx",
    "src/app/(dashboard)/studio/page.tsx",
    "src/app/(dashboard)/businesses/[id]/page.tsx",
    "src/app/(dashboard)/playbook/PlaybookBody.tsx",
    "src/app/api/search/route.ts",
    "src/app/api/notifications/route.ts",
  ]) {
    const src = strip(read(rel));
    if (/["'`]\/proposals|\/api\/proposals|api\/generate\/proposal/.test(src)) offenders.push(rel);
  }
  check("A2 nothing links at a deleted proposal route", offenders.length === 0, offenders.join(" "));
}
// The generator was the last caller of the model on this path.
{
  const offer = strip(read("src/lib/client-offer.ts"));
  const comp = strip(read("src/components/client/ClientOffer.tsx"));
  check("A3 the offer path calls no model", !/openai|OpenAI|createCompletion|chat\.completions/.test(offer + comp));
}

// ── B · Nothing was hard-deleted ────────────────────────────────────────────
{
  const schema = read("prisma/schema.prisma");
  check("B1 the Proposal model still exists", /^model Proposal \{/m.test(schema),
    "the rows must survive — removal is soft-delete, always");
  const mig = read("prisma/migrations/20260806120000_offer_page_replaces_proposal/migration.sql");
  check("B2 the migration soft-deletes, never DROPs", /UPDATE "Proposal" SET "deletedAt"/.test(mig));
  check("B3 the migration contains no DELETE or DROP",
    !/\bDELETE\s+FROM\b|\bDROP\s+TABLE\b|\bDROP\s+COLUMN\b/i.test(mig));
}

// ── C · Assembled, not generated: same input ⇒ same page ────────────────────
{
  const a = offerFor(true);
  const b = offerFor(true);
  check("C1 buildClientOffer is deterministic", JSON.stringify(a) === JSON.stringify(b));
  check("C2 the rendering is deterministic", render(a!) === render(b!));
  eq("C3 the prices come from constants, not a row", a?.setupFeeCad, SETUP_FEE_CAD);
  eq("C4 the retainer comes from constants", a?.monthlyRetainerCad, MONTHLY_RETAINER_CAD);
}

// ── D · The frozen computation is never re-run ──────────────────────────────
{
  const src = strip(read("src/lib/client-offer.ts"));
  check("D1 the assembler does not import computeAssessment", !/computeAssessment/.test(src),
    "recomputing would silently requote a client whose numbers were already agreed");
  // What it DOES do is read the stored blob defensively.
  check("D2 an unreadable blob yields null, never zeroes", readComputed({ nonsense: true }) === null);
  check("D3 null input yields null", readComputed(null) === null);
  check("D4 a real computed blob reads back", readComputed(assessment(true)) !== null);
  // The figures on the page are the stored figures, untouched.
  const stored = assessment(true);
  const o = buildClientOffer({ business: PROSPECT, computed: stored, workflowToggles: {} })!;
  eq("D5 the total is the stored total", o.totalLow, stored.totalLow);
  eq("D6 a freshly-computed derivation passes through untouched", o.derivation, stored.derivation);

  // THE STALE-ROW CASE, which is the one that bit in production. `derivation` is
  // frozen on the row, so an assessment saved before the money law carries an
  // unmarked "$3,000" forever — printed directly under a marked "CAD $6,550".
  // Re-running the model to fix a currency marker would requote a client who
  // already agreed a number, so only the MARKER is repaired.
  {
    const stale = {
      ...stored,
      derivation: "Built from 60 enquiries a month at $3,000 a job, a 30% close rate.",
    };
    const repaired = buildClientOffer({ business: PROSPECT, computed: stale, workflowToggles: {} })!;
    check("D8 a stale derivation gets its marker back",
      repaired.derivation.includes("CAD $3,000"), repaired.derivation);
    // The load-bearing half: NO DIGIT MOVED. Compare the digit sequences.
    const digits = (s: string) => (s.match(/\d[\d,]*/g) ?? []).join("|");
    eq("D9 the repair changes no digits", digits(repaired.derivation), digits(stale.derivation));
    check("D10 the repair does not double-mark",
      !/CAD\s+CAD/.test(repaired.derivation), repaired.derivation);
    // And a figure somebody wrote in another currency on purpose is left alone.
    const usd = { ...stored, derivation: "Industry cost per lead runs US$84 before conversion." };
    const untouched = buildClientOffer({ business: PROSPECT, computed: usd, workflowToggles: {} })!;
    eq("D11 a deliberately foreign figure is not rewritten as CAD",
      untouched.derivation, usd.derivation);
  }
  const page = strip(read("src/app/p/[publicId]/page.tsx"));
  check("D7 the public page refuses only an UNREADABLE assessment", /if \(!offer\) notFound\(\)/.test(page) && !/offer\.priced/.test(page),
    "an assessment without the two numbers renders its rows unpriced; only a blob that cannot be read 404s");
}

// ── E · The closing links fail closed ───────────────────────────────────────
{
  const o = offerFor(true)!;
  const html = render(o);
  const visible = html.replace(/<[^>]+>/g, " ");
  const hrefs = Array.from(html.matchAll(/<a[^>]+href="([^"]*)"/g)).map((m) => m[1]);
  check("E1 no empty or placeholder href", !hrefs.some((h) => !h || h === "#" || h === "undefined"), hrefs.join(" "));
  eq("E2 the agreement is on the offer exactly when it is configured", Boolean(o.agreement), Boolean(AGREEMENT_URL));
  eq("E2b the payment link is on the offer exactly when it is configured", Boolean(o.payment), Boolean(PAYMENT_URL));
  // The unset branch is the DEFAULT state of a fresh clone, so it is the one
  // that has to be safe. Asserted directly rather than left to whichever way
  // the environment happens to be configured when this runs.
  const bare = render({ ...o, agreement: undefined, payment: undefined });
  const bareVisible = bare.replace(/<[^>]+>/g, " ");
  check("E3 with neither link set there is no closing section at all", !/Ready to start/.test(bareVisible));
  check("E3b …and no env var name or placeholder reaches the client",
    !/LINK NOT SET|not set/i.test(bareVisible + visible) && !/NEXT_PUBLIC_/.test(bare + html));
  const onlyPay = render({ ...o, agreement: undefined, payment: { label: "Pay now", href: "https://pay.example/x" } });
  check("E3c one link set renders that button alone",
    /href="https:\/\/pay\.example\/x"/.test(onlyPay) && !/Sign the agreement/.test(onlyPay) &&
      !/LINK NOT SET|not set/i.test(onlyPay.replace(/<[^>]+>/g, " ")) && !/NEXT_PUBLIC_/.test(onlyPay));
  const comp = strip(read("src/components/client/ClientOffer.tsx"));
  check("E4 the component has no placeholder branch left to render", !/LINK NOT SET|missingEnvVar/.test(comp));
  // …and the operator is told instead, naming the button that is missing.
  const problems = preSendProblems(null);
  check("E5 the pre-send check names every missing closing button",
    (Boolean(AGREEMENT_URL) || problems.some((p) => p.includes("Sign the agreement"))) &&
      (Boolean(PAYMENT_URL) || problems.some((p) => p.includes("Pay now"))),
    problems.join(" | "));
  // …for THIS client: each screen passes the business's own agreement link in.
  for (const [rel, threaded] of [
    ["src/app/(dashboard)/library/page.tsx", /agreementUrl=\{item\.business\.agreementUrl\}/],
    ["src/components/call/ZoomRunner.tsx", /agreementUrl=\{business\.agreementUrl\}/],
    ["src/components/businesses/ClientKit.tsx", /agreementUrl: string \| null;/],
  ] as const) {
    const src = strip(read(rel));
    check(`E5b ${rel} shows the pre-send check for this client`,
      /preSendProblems\(agreementUrl\)/.test(src) && threaded.test(src));
  }

  // The stylesheet must be injected raw, not as a JSX child. As a child React
  // escapes its quotes on the server and not on the client, hydration fails, and
  // React repaints the whole document — a flash of unstyled content on the page
  // a client opens. Caught in the browser, pinned here.
  check("E6 the stylesheet is injected raw so hydration matches",
    /<style dangerouslySetInnerHTML=\{\{ __html: CSS \}\} \/>/.test(comp) && !/<style>\{CSS\}<\/style>/.test(comp),
    "a <style>{CSS}</style> child escapes quotes server-side only and breaks hydration");
}

// ── F · A localhost URL can never be handed to a client ─────────────────────
{
  check("F1 running on localhost, a client link points at the live site",
    PUBLIC_BASE_URL === (APP_URL_IS_LOCAL ? LIVE_URL : APP_URL) && /^https:\/\//.test(LIVE_URL));
  const url = offerShareUrl("abc123");
  check("F2 the share URL is absolute or absent, never localhost",
    url === null || !/localhost|127\.0\.0\.1/.test(url), String(url));
  eq("F3 the relative path always works for the operator", offerPath("abc123"), "/p/abc123");
  check("F4 the refusal names the variable", /NEXT_PUBLIC_APP_URL/.test(SHARE_URL_UNSET));
  // Both copy controls must route through it — a second hand-built URL is how
  // the two surfaces drift apart.
  for (const rel of [
    "src/app/(dashboard)/library/page.tsx",
    "src/components/businesses/ClientKit.tsx",
    "src/app/(present)/library/[id]/calculator/page.tsx",
  ]) {
    const src = strip(read(rel));
    check(`F5 ${rel} copies via offerShareUrl`, /offerShareUrl\(/.test(src));
    check(`F6 ${rel} builds no share URL by hand`, !/APP_URL\}?\/p\/|`\$\{APP_URL/.test(src));
  }
}

// ── G · The build list is derived from the catalogue ────────────────────────
{
  const all = offerFor(true, {})!;
  eq("G1 every workflow appears exactly once",
    all.installed.length + all.omitted.length, WORKFLOWS.length);
  check("G2 default is everything installed", all.omitted.length === 0);
  eq("G3 installedCount is the list length", all.installedCount, all.installed.length);

  // Switch every decidable workflow off. The nine must survive.
  const allOff: Record<string, boolean> = {};
  for (const w of DECIDABLE_WORKFLOWS) allOff[w.id] = false;
  const stripped = offerFor(true, allOff)!;
  eq("G4 only the five can be removed", stripped.omitted.length, DECIDABLE_WORKFLOWS.length);
  eq("G5 the nine always survive", stripped.installed.length, ALWAYS_INSTALLED_COUNT);
  check("G6 no every_build workflow is ever omitted",
    stripped.omitted.every((o) => WORKFLOWS.find((w) => w.id === o.id)?.applicability.kind !== "every_build"));
  check("G7 every omission states its reason",
    stripped.omitted.every((o) => Boolean(o.omittedBecause?.length)),
    "an omission with no reason reads to a client as something we forgot");
  // And a stray key for one of the nine is dropped, not honoured. Someone with
  // the businessId can PATCH any JSON they like into Business.workflowToggles.
  const forged = offerFor(true, { "instant-lead-response": false })!;
  check("G8 a forged toggle for an always-installed workflow is ignored",
    forged.omitted.length === 0);

  // WHERE THAT PROTECTION ACTUALLY LIVES. G8 passes because readDecisions()
  // returns keys for the five and nothing else, so a forged key for one of the
  // nine is never in the map to be read. The `isDecidable` test in
  // buildClientOffer is a second, redundant guard — removing it changes no
  // behaviour, which a first attempt at this section proved by injecting it and
  // watching every check still pass.
  //
  // So the load-bearing thing is asserted directly: the raw toggles blob is
  // never read. Bypassing readDecisions is the one edit that would put a
  // client's own forged JSON in charge of what we install.
  const src = strip(read("src/lib/client-offer.ts"));
  check("G9 toggles are resolved through readDecisions, never read raw",
    /readDecisions\(src\.workflowToggles\)/.test(src) &&
      !/src\.workflowToggles\s*(as|\[)/.test(src),
    "a raw read lets a forged key remove a workflow that installs in every build");
}

// ── H · The all-clean outcome is a real page, not an error state ────────────
{
  const clean = offerFor(false)!;
  check("H1 all-clean is recognised", clean.allClean);
  eq("H2 nothing is priced", clean.totalHigh, 0);
  eq("H3 no leak rows", clean.leakRows.length, 0);
  eq("H4 every question came back covered", clean.cleanRows.length, LEAKS.length);
  const html = render(clean);
  check("H5 the page still renders the build", html.includes(WORKFLOWS[0].name));
  check("H6 the page still renders the prices", /CAD\s*\$6,500/.test(html.replace(/<[^>]+>/g, " ")));
  check("H7 it does not read as a failure", !/error|failed|unavailable/i.test(html.replace(/<[^>]+>/g, " ")));
}

// ── I · No numbers, no figures ──────────────────────────────────────────────
// Without their enquiry count and job value every figure would be built on a
// number nobody gave us. The rows still render — what they said and what it
// costs them in words — and no leak figure appears anywhere on the page.
{
  const inputs = emptyInputs();
  for (const q of LEAKS) inputs.answers[q.id] = q.options.length - 1;
  const o = buildClientOffer({ business: PROSPECT, computed: computeAssessment(inputs), workflowToggles: {} })!;
  check("I1 an assessment without the two numbers still builds an offer", o !== null);
  check("I2 …marked unpriced", !o.priced);
  eq("I3 every answered, uncovered question is still a row", o.leakRows.length, LEAKS.length);
  check("I4 …and not one row carries a figure", o.leakRows.every((r) => r.monthlyLow === null && r.monthlyHigh === null));
  check("I5 an unanswered sheet is not mistaken for a clean one", !o.allClean && o.cleanRows.length === 0);
  // React writes an apostrophe as &#x27; — a reader sees an apostrophe.
  const visible = render(o).replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'");
  const setup = `CAD $${SETUP_FEE_CAD.toLocaleString("en-CA")}`;
  const retainer = `CAD $${MONTHLY_RETAINER_CAD.toLocaleString("en-CA")}`;
  const figures = (visible.match(/\$\s?[\d,]+/g) ?? []).map((f) => `CAD ${f.replace(/\s/g, "")}`);
  check("I6 the only dollar figures on the page are the two prices",
    figures.every((f) => f === setup || f === retainer), figures.join(" "));
  check("I7 no total section without a total", !/What that adds up to|Estimated monthly recoverable/.test(visible));
  check("I8 the rows still say what they cost in words", visible.includes(LEAKS[0].options[LEAKS[0].options.length - 1].consequence));
}

// ── J · The floor: no "CAD $50–50/mo", and the column still adds up ────────
{
  // The real shipped model never prices a row under the floor…
  let sub = 0;
  for (const vol of [3, 8, 20, 60]) for (const jv of [150, 300, 900]) {
    const inputs = emptyInputs();
    inputs.monthlyEnquiries = vol;
    inputs.avgJobValue = jv;
    for (const q of LEAKS) inputs.answers[q.id] = 1;
    const c = computeAssessment(inputs);
    for (const r of c.rows) if (r.monthlyHigh !== null && (r.monthlyHigh < 100 || r.monthlyLow === r.monthlyHigh)) sub++;
  }
  eq("J1 across 12 small-business shapes, no row is priced under CAD $100 or at one repeated figure", sub, 0);

  // …and an assessment frozen BEFORE the floor loses its token row from the page
  // and from the total together. This is Crangle's real frozen shape.
  const legacy = {
    ...assessment(true),
    rows: [
      { id: "after", label: "After hours", answerText: "x", consequence: "x", fix: "", assumed: false, clean: false, monthlyLow: 1100, monthlyHigh: 2100 },
      { id: "reactivate", label: "Past customers & old quotes", answerText: "Never", consequence: "x", fix: "", assumed: false, clean: false, monthlyLow: 50, monthlyHigh: 50 },
    ],
    customRows: [],
    totalLow: 1150,
    totalHigh: 2150,
    annualLow: 13800,
    annualHigh: 25800,
  };
  const o = buildClientOffer({ business: PROSPECT, computed: legacy, workflowToggles: {} })!;
  check("J2 the CAD $50–50 row does not render", !o.leakRows.some((r) => r.id === "reactivate"));
  eq("J3 the total drops by exactly that row (low)", o.totalLow, 1100);
  eq("J4 …(high)", o.totalHigh, 2100);
  eq("J5 the annual figure follows the total", o.annualHigh, 2100 * 12);
  const visible = render(o).replace(/<[^>]+>/g, " ");
  check("J6 nothing on the page reads 50–50", !/\$50–50/.test(visible));
}

// ── K · The build: fifteen in the catalogue, a demo on every card ──────────
{
  eq("K1 fifteen workflows", WORKFLOWS.length, 15);
  const names = WORKFLOWS.map((w) => w.name);
  for (const n of ["Arrival Confirmation + Reminders", "Cancellation Guard", "Missed Visit Recovery", "Deposit by Text", "Estimate Follow-Up", "Owner Hot-Lead Alert", "60-Day Nurture"]) {
    check(`K2 the site's name is the catalogue's: ${n}`, names.includes(n));
  }
  for (const n of ["Booking Confirmation + Reminders", "Appointment Cancelled — Stop Reminders", "No-Show Recovery", "Text-to-Pay"]) {
    check(`K3 the old name is gone: ${n}`, !names.includes(n));
  }
  check("K4 every workflow has a demo, whether or not a given build ticks it",
    WORKFLOWS.every((w) => w.demo && w.demo.trigger && w.demo.steps.length === 3 && w.demo.outcome));
  const all = offerFor(true, {})!;
  check("K5 every installed card carries its demo", all.installed.every((w) => Boolean(w.demo)));
  check("K6 an omitted workflow carries no demo — no pitch for work we are not doing",
    offerFor(true, { "text-to-pay": false })!.omitted.every((w) => !w.demo));
  const html = render(all);
  check("K7 the header count is the ticked count, not a constant",
    html.includes(`${all.installedCount} automations, built inside your own account`));
  const fewer = offerFor(true, Object.fromEntries(DECIDABLE_WORKFLOWS.map((w) => [w.id, false])))!;
  check("K8 …and it moves when a workflow is switched off",
    render(fewer).includes(`${fewer.installedCount} automations, built inside your own account`) &&
      fewer.installedCount < all.installedCount);
  check("K9 each card is a button that opens a dialog", (html.match(/aria-haspopup="dialog"/g) ?? []).length === all.installedCount);
  const comp = strip(read("src/components/client/WorkflowDemo.tsx"));
  check("K10 hand-off chips only reach workflows in THIS build",
    /handsOffTo\.map\(\(id\) => byId\.get\(id\)\)\.filter/.test(comp));
}

// ── L · The header names the trade and a real city ─────────────────────────
{
  const manual = buildClientOffer({
    business: { name: "Crangle Roofing", industry: "Roofing", city: "ON M5V 1K4", address: "12 King St W, Toronto, ON M5V 1K4, Canada", agreementUrl: null },
    computed: assessment(true),
    workflowToggles: {},
  })!;
  eq("L1 a postal code stored as the city is read back out of the address", manual.business.city, "Toronto");
  eq("L2 the trade is the lead record's", manual.business.trade, "Roofing");
  check("L3 the subtitle reads trade · city", render(manual).includes("Roofing · Toronto"));
  const noAddress = buildClientOffer({
    business: { name: "X", industry: "Roofing", city: "TX 75201", address: null, agreementUrl: null },
    computed: assessment(true),
    workflowToggles: {},
  })!;
  eq("L4 with no address to read, a postal code is dropped rather than printed", noAddress.business.city, null);
  eq("L5 a real city passes through untouched", offerFor(true)!.business.city, PROSPECT.city);
}

// ── M · The overlap sentence states the rule, not a hedge ───────────────────
{
  const fresh = offerFor(true)!;
  check("M1 a new assessment says each lead is counted once", /Each lead is counted once/.test(fresh.derivation), fresh.derivation);
  const stale = buildClientOffer({
    business: PROSPECT,
    computed: {
      ...assessment(true),
      derivation:
        "Built from 60 enquiries a month at CAD $3,000 a job. Every row is already cut 30% — the same lost lead can show up in more than one, so the rows add up to the total.",
    },
    workflowToggles: {},
  })!;
  check("M2 a frozen old sentence is re-worded on the page", !/already cut|rows add up to the total/.test(stale.derivation), stale.derivation);
  check("M3 …keeping its percentage", /trimmed 30%/.test(stale.derivation), stale.derivation);
  const staleClaim = buildClientOffer({
    business: PROSPECT,
    computed: {
      ...assessment(true),
      derivation: "Built from 60 enquiries a month at CAD $3,000 a job, a 30% close rate, and published industry benchmarks.",
    },
    workflowToggles: {},
  })!;
  eq("M4 a frozen claim of published benchmarks is dropped on the page, the figures kept",
    staleClaim.derivation, "Built from 60 enquiries a month at CAD $3,000 a job and a 30% close rate.");

  // "These areas came back covered" over a single area read as a template.
  const withClean = (n: number) => {
    const inputs = emptyInputs();
    inputs.monthlyEnquiries = 45;
    inputs.avgJobValue = 850;
    LEAKS.forEach((leak, i) => (inputs.answers[leak.id] = i < n ? 0 : 1));
    return render(buildClientOffer({ business: PROSPECT, computed: computeAssessment(inputs), workflowToggles: {} })!);
  };
  const one = withClean(1);
  check("M5 one covered area is spoken of as one", /This area came back covered/.test(one) && !/These areas/.test(one));
  check("M6 several are spoken of as several", /These areas came back covered/.test(withClean(2)));
}

// ── N · The agreement link is per client, and fails closed ─────────────────
// His own https link wins; blank falls back to the env default; with neither
// there is no button and the operator is told. Proven in-process for what does
// not depend on the env, then in a child process with the env var SET and then
// UNSET — a fresh clone has no .env, and that branch must be the safe one.
{
  eq("N1 the client's own link wins", resolveAgreementUrl(OWN_AGREEMENT), OWN_AGREEMENT);
  eq("N1b …trimmed", resolveAgreementUrl(`  ${OWN_AGREEMENT}  `), OWN_AGREEMENT);
  for (const blank of ["", "   ", null, undefined]) {
    eq(`N2 blank (${JSON.stringify(blank)}) falls back to the env default`, resolveAgreementUrl(blank), AGREEMENT_URL);
  }
  // A stored value that is not https — written by hand, or before the intake
  // route checked — must never become the href a client clicks.
  for (const bad of ["http://sign.example/x", "javascript:alert(1)", "mailto:kevin@example.com", "/agreement", "sign.example/x", "not a url", "https://"]) {
    const o = buildClientOffer({ business: { ...PROSPECT, agreementUrl: bad }, computed: assessment(true), workflowToggles: {} })!;
    const hrefs = Array.from(render(o).matchAll(/<a[^>]+href="([^"]*)"/g)).map((m) => m[1]);
    check(`N3 a stored ${JSON.stringify(bad)} is not used as an href`,
      resolveAgreementUrl(bad) === AGREEMENT_URL && o.agreement?.href === AGREEMENT_URL && !hrefs.includes(bad),
      `agreement=${o.agreement?.href} hrefs=${hrefs.join(" ")}`);
  }

  const ENV = "https://env.example/blank-template";
  const PAY = "https://pay.example/x";
  const probe = (value: string | undefined) => {
    // The payment link is pinned so (c) renders the payment-only close the
    // client really sees, not an empty section that proves nothing.
    const env: NodeJS.ProcessEnv = { ...process.env, [PAYMENT_URL_ENV_VAR]: PAY };
    if (value === undefined) delete env[AGREEMENT_URL_ENV_VAR];
    else env[AGREEMENT_URL_ENV_VAR] = value;
    const r = spawnSync(process.execPath, [...process.execArgv, __filename, "--agreement-probe"], { env, encoding: "utf8" });
    const last = (r.stdout ?? "").trim().split("\n").pop() ?? "";
    try {
      return JSON.parse(last) as { env: string | null; rows: { stored: string | null; href: string | null; hrefs: string[]; signs: boolean; placeholder: boolean; problems: string[] }[] };
    } catch {
      failures.push(`N0 the ${value ? "env-set" : "env-unset"} probe did not run — ${r.stderr || r.error}`);
      return null;
    }
  };
  const on = probe(ENV);
  const off = probe(undefined);
  if (on && off) {
    eq("N4 the env-set probe really had the env default", on.env, ENV);
    eq("N4b the env-unset probe really had none", off.env, null);
    const row = (p: typeof on, stored: string | null) => p.rows.find((r) => r.stored === stored)!;
    const agreementLines = (r: { problems: string[] }) => r.problems.filter((p) => /agreement/i.test(p));

    // (a) His own link wins over the env, and over its absence.
    for (const [label, p] of [["env set", on], ["env unset", off]] as const) {
      const r = row(p, OWN_AGREEMENT);
      eq(`N5 (a) ${label}: the client's own link is the button`, r.href, OWN_AGREEMENT);
      check(`N5b (a) ${label}: …rendered as the href`, r.hrefs.includes(OWN_AGREEMENT) && r.signs, r.hrefs.join(" "));
      eq(`N5c (a) ${label}: the pre-send check says nothing about the agreement`, agreementLines(r).length, 0);
    }
    // (b) Blank falls back to the env default.
    for (const stored of ["", "   ", null]) {
      const r = row(on, stored);
      eq(`N6 (b) blank ${JSON.stringify(stored)} + env set: the env default is the button`, r.href, ENV);
      eq(`N6b (b) blank ${JSON.stringify(stored)} + env set: nothing to warn about`, agreementLines(r).length, 0);
    }
    // (c) Neither: no button, nothing for the client to read, and we are told.
    for (const stored of ["", "   ", null]) {
      const r = row(off, stored);
      eq(`N7 (c) blank ${JSON.stringify(stored)} + env unset: no agreement on the offer`, r.href, null);
      check(`N7b (c) blank ${JSON.stringify(stored)} + env unset: no "Sign the agreement" on the page`, !r.signs);
      check(`N7c (c) blank ${JSON.stringify(stored)} + env unset: the payment-only close, with no placeholder or env var name`,
        r.hrefs.includes(PAY) && !r.placeholder, r.hrefs.join(" "));
      check(`N7d (c) blank ${JSON.stringify(stored)} + env unset: the pre-send check names the gap`,
        r.problems.includes(AGREEMENT_UNSET) && /Sign the agreement/.test(AGREEMENT_UNSET),
        r.problems.join(" | "));
    }
    // A bad stored value behaves as blank on both sides — never as the href.
    const badOn = row(on, "http://sign.example/harbourline-air");
    const badOff = row(off, "http://sign.example/harbourline-air");
    check("N8 an http:// stored link is ignored with the env set", badOn.href === ENV && !badOn.hrefs.includes(badOn.stored!));
    check("N8b …and with it unset: no button, and the gap is named",
      badOff.href === null && !badOff.signs && badOff.problems.includes(AGREEMENT_UNSET));
  }
}

// ── Q · The Library card is the four things a client gets, and nothing else ─
{
  const kit = strip(read("src/components/businesses/ClientKit.tsx"));
  eq("Q1 the four, in order",
    Array.from(kit.matchAll(/<KitRow[\s\S]*?title="([^"]+)"/g)).map((m) => m[1]).join(" > "),
    "Calculator > Demo > Offer page > Full scope one-pager");
  check("Q2 everything it opens gets its own tab, off the shared one",
    /target="_blank"/.test(kit.slice(kit.indexOf("function OpenLink("), kit.indexOf("function CopyLink("))));
  const lib = strip(read("src/app/(dashboard)/library/page.tsx"));
  check("Q3 the Library shows it whenever asset packs are off",
    /\{open && !ASSET_PACKS_ENABLED && \(\s*<ClientKit/.test(lib) && /\{open && ASSET_PACKS_ENABLED && \(/.test(lib));

  // The demo is a public file a client opens, so it must be whole and quiet:
  // served at DEMO_PATH, and loading nothing from anywhere else.
  check("Q4 /demo serves public/demo.html",
    DEMO_PATH === "/demo" && /source: '\/demo', destination: '\/demo\.html'/.test(read("next.config.mjs")) && !gone("public/demo.html"));
  check("Q5 the demo can load nothing external", /Content-Security-Policy" content="default-src 'none'/.test(read("public/demo.html")));

  // Hidden means hidden: while the switch is off, no screen may offer a pack.
  check("Q6 asset packs are one switch, and it is off", ASSET_PACKS_ENABLED === false);
  for (const rel of [
    "src/app/(dashboard)/crm/page.tsx",
    "src/app/(dashboard)/businesses/page.tsx",
    "src/app/(dashboard)/businesses/[id]/page.tsx",
    "src/app/(dashboard)/dashboard/DashboardBody.tsx",
    "src/app/(dashboard)/library/[id]/intake/page.tsx",
    "src/app/(dashboard)/playbook/PlaybookBody.tsx",
    "src/components/dashboard/CommandPalette.tsx",
    "src/components/businesses/SavedBusinessCard.tsx",
  ]) {
    check(`Q7 ${rel} reads the switch`, (strip(read(rel)).match(/ASSET_PACKS_ENABLED/g) ?? []).length >= 2);
  }
}

// ── Report ──────────────────────────────────────────────────────────────────
if (failures.length > 0) {
  console.error(`\n✗ verify-offer-page: ${failures.length} FAILED, ${pass} passed\n`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  console.error("");
  process.exit(1);
}
console.log(`✓ verify-offer-page: ${pass} assertions passed`);
console.log(`  build: ${ALWAYS_INSTALLED_COUNT} always installed + ${DECIDABLE_WORKFLOWS.length} decisions = ${WORKFLOWS.length}`);
console.log(`  share base: ${PUBLIC_BASE_URL ?? "(unset — copy refuses, by design)"}`);
