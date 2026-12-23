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
//   R. FOUNDING AND STANDARD are one switch: each mode has its own price card,
//      its own payment link and its own Pay button, and in founding mode the
//      standard prices appear nowhere on the page or in its metadata.
//
// The money law on this page lives in verify-phase4 sections H and J — it is a
// law about every prospect-facing surface, not about this one page, so it stays
// where the other surfaces are checked rather than being copied here.

import { spawnSync } from "child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "fs";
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
  paymentUnset,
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
  FOUNDING_FEE_CAD,
  LIVE_URL,
  MONTHLY_RETAINER_CAD,
  OFFER_MODE,
  OFFER_MODE_ENV_VAR,
  PAYMENT_URL,
  PAYMENT_URLS,
  PAYMENT_URL_ENV_VAR,
  PAYMENT_URL_ENV_VARS,
  PAY_NOW_CAD,
  PUBLIC_BASE_URL,
  SERVICE_AGENT_CAD,
  SETUP_FEE_CAD,
  readOfferMode,
  type OfferMode,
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
function offerFor(worst: boolean, toggles: unknown = {}, mode: OfferMode = OFFER_MODE) {
  return buildClientOffer({ business: PROSPECT, computed: assessment(worst), workflowToggles: toggles }, mode);
}
type Built = NonNullable<ReturnType<typeof buildClientOffer>>;
const render = (o: Built): string => renderToStaticMarkup(createElement(ClientOffer, { offer: o }));
/** What a reader sees: tags and the stylesheet out, React's escapes read back. */
const seen = (html: string): string =>
  html
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    // React's <!-- --> text separators are not a gap a reader sees.
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
/** Every file under a folder, for a scan that must not miss one. */
function filesUnder(rel: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(ROOT, rel))) {
    const child = `${rel}/${name}`;
    if (statSync(join(ROOT, child)).isDirectory()) out.push(...filesUnder(child));
    else if (/\.(ts|tsx)$/.test(name)) out.push(child);
  }
  return out;
}

// Section R runs THIS file again in a child process with the offer mode and
// the two payment links set each way, so the switch itself is proven: what the
// env says is what a client is shown and where the Pay button goes.
if (process.argv.includes("--mode-probe")) {
  const clean = offerFor(false)!;
  const worst = offerFor(true)!;
  const html = render(clean);
  console.log(JSON.stringify({
    mode: OFFER_MODE,
    offerMode: worst.mode,
    payHref: worst.payment?.href ?? null,
    payLabel: worst.payment?.label ?? null,
    hrefs: Array.from(render(worst).matchAll(/<a[^>]+href="([^"]*)"/g)).map((m) => m[1]),
    seen: seen(html),
    standardPriceInHtml: /6,?500|1,?000/.test(html),
    problems: preSendProblems("https://sign.example/x"),
  }));
  process.exit(0);
}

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
  eq("C5 the founding fee comes from constants", a?.foundingFeeCad, FOUNDING_FEE_CAD);
  eq("C6 the Service Agent price comes from constants", a?.serviceAgentCad, SERVICE_AGENT_CAD);
  eq("C7 the offer carries the mode that is on", a?.mode, OFFER_MODE);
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
  check("E3 with neither link set there is no closing block at all", !/class="lgp-close"|<a[\s>]/.test(bare) && !/Sign first/.test(bareVisible));
  check("E3b …and no env var name or placeholder reaches the client",
    !/LINK NOT SET|not set/i.test(bareVisible + visible) && !/NEXT_PUBLIC_/.test(bare + html));
  const onlyPay = render({ ...o, agreement: undefined, payment: { label: "Pay CAD $1,500", href: "https://pay.example/x" } });
  check("E3c one link set renders that button alone",
    /href="https:\/\/pay\.example\/x"/.test(onlyPay) && !/Sign the agreement/.test(onlyPay) &&
      !/LINK NOT SET|not set/i.test(onlyPay.replace(/<[^>]+>/g, " ")) && !/NEXT_PUBLIC_/.test(onlyPay));
  check("E3d …and the note does not tell them to sign something that is not there",
    !/Sign first|Sign the agreement|then pay/.test(seen(onlyPay)), seen(onlyPay).slice(-200));
  const comp = strip(read("src/components/client/ClientOffer.tsx"));
  check("E4 the component has no placeholder branch left to render", !/LINK NOT SET|missingEnvVar/.test(comp));
  // …and the operator is told instead, naming the button that is missing.
  const problems = preSendProblems(null);
  check("E5 the pre-send check names every missing closing button",
    (Boolean(AGREEMENT_URL) || problems.some((p) => p.includes("Sign the agreement"))) &&
      (Boolean(PAYMENT_URL) || problems.some((p) => p.includes("Pay CAD $") && p.includes(PAYMENT_URL_ENV_VAR))),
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
  // The page is three things (owner ruling, 2026-12-23): the monthly total,
  // the price card and the two buttons. With nothing lost there is no total to
  // state, so the all-clean page is the price card and the buttons.
  check("H5 the all-clean page is still the price card", (html.match(/class="lgp-price"/g) ?? []).length === 1);
  // The price is the mode's: founding shows the founding fee, standard the build.
  for (const mode of ["founding", "standard"] as const) {
    const text = seen(render(offerFor(false, {}, mode)!));
    const want = `CAD $${PAY_NOW_CAD[mode].toLocaleString("en-CA")}`;
    check(`H6 the ${mode} page still renders its price`, text.includes(want), want);
  }
  check("H7 it does not read as a failure", !/error|failed|unavailable/i.test(html.replace(/<[^>]+>/g, " ")));
  check("H8 it states no loss it did not find", !/is losing|Estimate, not a guarantee|a month\b/.test(seen(html)));
  check("H9 …with no pills and no total", !/class="lgp-(pill|figure)"/.test(html));
}

// ── I · No numbers, no figures ──────────────────────────────────────────────
// Without their enquiry count and job value every figure would be built on a
// number nobody gave us. So the monthly total is left out, and the page is the
// price card and the buttons: no leak figure appears anywhere on it.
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
  const cadOf = (n: number) => `CAD $${n.toLocaleString("en-CA")}`;
  // Each mode's own prices, and nothing else with a dollar sign on it.
  const PRICES: Record<OfferMode, string[]> = {
    founding: [cadOf(FOUNDING_FEE_CAD), cadOf(SERVICE_AGENT_CAD)],
    standard: [cadOf(SETUP_FEE_CAD), cadOf(MONTHLY_RETAINER_CAD)],
  };
  for (const mode of ["founding", "standard"] as const) {
    const text = seen(render({ ...o, mode }));
    const figures = (text.match(/\$\s?[\d,]+/g) ?? []).map((f) => `CAD ${f.replace(/\s/g, "").replace(/,$/, "")}`);
    check(`I6 the only dollar figures on the ${mode} page are that offer's prices`,
      figures.length > 0 && figures.every((f) => PRICES[mode].includes(f)), figures.join(" "));
  }
  const visible = seen(render(o));
  check("I7 no total without a total", !/is losing|a month\b|Estimate, not a guarantee|What that adds up to|Estimated/.test(visible));
  check("I8 no leaking area is named: the page has no rows and no pills", o.leakRows.length > 0 && o.leakRows.every((r) => !visible.includes(r.label)));
  // No rows and no math: what they answered and what it costs in words stay in
  // the calculator, where they were said out loud.
  const worstOption = LEAKS[0].options[LEAKS[0].options.length - 1];
  check("I9 …as a name only: no answer, no consequence, no fix",
    !visible.includes(worstOption.consequence) && o.leakRows.every((r) => !r.fix || !visible.includes(r.fix)));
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

// ── K · The build: fifteen in the catalogue, and none of it on the page ─────
// The page used to list what is installed, and before that to open each
// workflow into a demo. It names no workflow now (owner ruling, 2026-12-23).
// The build is still decided and still in the data, for the operator's screens;
// the demos stay in the catalogue. WorkflowDemo.tsx went with the page that
// used it.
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
  check("K7 no workflow is named on the page",
    all.installed.length > 0 && all.installed.every((w) => !seen(html).includes(w.name)) && !/class="lgp-(list|note)"/.test(html));
  const fewer = offerFor(true, Object.fromEntries(DECIDABLE_WORKFLOWS.map((w) => [w.id, false])))!;
  const fewerHtml = render(fewer);
  check("K8 switching a workflow off moves the build in the data, and not one word on the page",
    fewer.installedCount < all.installedCount && fewer.installed.length === fewer.installedCount && seen(fewerHtml) === seen(html));
  check("K8b a workflow that is not installed is not on the page at all",
    fewer.omitted.length > 0 &&
      fewer.omitted.every((w) => !seen(fewerHtml).includes(w.name) && !seen(fewerHtml).includes(w.omittedBecause ?? "\u0000")) &&
      !/not install/i.test(seen(fewerHtml)));
  check("K9 no demos on the page: no card opens a dialog",
    !/aria-haspopup|<dialog|lgp-card|lgp-demo/.test(html) &&
      !/WorkflowDemo/.test(strip(read("src/components/client/ClientOffer.tsx"))));
  check("K9b the demo component is gone with the page that used it, and nothing imports it",
    gone("src/components/client/WorkflowDemo.tsx") &&
      filesUnder("src").every((rel) => !/client\/WorkflowDemo|WorkflowDemos|DEMO_CSS/.test(read(rel))));
}

// ── L · The trade and a real city are still read; the page has no header ───
{
  const manual = buildClientOffer({
    business: { name: "Crangle Roofing", industry: "Roofing", city: "ON M5V 1K4", address: "12 King St W, Toronto, ON M5V 1K4, Canada", agreementUrl: null },
    computed: assessment(true),
    workflowToggles: {},
  })!;
  eq("L1 a postal code stored as the city is read back out of the address", manual.business.city, "Toronto");
  eq("L2 the trade is the lead record's", manual.business.trade, "Roofing");
  {
    const page = render(manual);
    // A document says who it is for. The name is its title and is in the label
    // over the figure; the trade and the city are not on the page at all.
    check("L3 the page is headed by who it is for: the name is its title, with no trade or city under it",
      /<h1 class="lgp-title">Crangle Roofing<\/h1>/.test(page) && seen(page).includes("Offer for") &&
        seen(page).includes("What Crangle Roofing is losing") && (seen(page).match(/Crangle Roofing/g) ?? []).length === 2 &&
        !page.includes("Roofing · Toronto") && !/Toronto/.test(seen(page)));
  }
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

  // A sheet that is part covered, part leaking: the page states the total and
  // names no area at all, leaking or covered.
  const withClean = (n: number) => {
    const inputs = emptyInputs();
    inputs.monthlyEnquiries = 45;
    inputs.avgJobValue = 850;
    LEAKS.forEach((leak, i) => (inputs.answers[leak.id] = i < n ? 0 : 1));
    const o = buildClientOffer({ business: PROSPECT, computed: computeAssessment(inputs), workflowToggles: {} })!;
    const html = render(o);
    return { o, pills: Array.from(html.matchAll(/class="lgp-pill">([^<]+)</g)).map((m) => m[1].replace(/&amp;/g, "&")), text: seen(html) };
  };
  const part = withClean(2);
  check("M5 no leaking area is named on the page",
    part.pills.length === 0 && part.o.leakRows.length > 0 && part.o.leakRows.every((r) => !part.text.includes(r.label)), part.pills.join(" | "));
  check("M6 a covered area is not listed, and the page does not call itself clean",
    part.o.cleanRows.length === 2 && part.o.cleanRows.every((r) => !part.text.includes(r.label)) && !/No leak found/.test(part.text));
  // One big range with the scan's own total, its label above and the small
  // print below, and no row math under it.
  const total = `CAD $${part.o.totalLow.toLocaleString("en-CA")}`;
  const range = `${total} to $${part.o.totalHigh.toLocaleString("en-CA")} a month`;
  check("M7 a priced sheet states the monthly range once, from the scan",
    part.o.priced && part.o.totalHigh > part.o.totalLow &&
      part.text.includes(`What ${PROSPECT.name} is losing ${range} Estimate, not a guarantee.`) &&
      (part.text.match(/a month\b/g) ?? []).length === 1, range);
  {
    // One figure, not a range, when the scan's low and high are the same.
    const flat = seen(render({ ...part.o, totalLow: 2400, totalHigh: 2400 }));
    check("M7b a total that is one figure is written as one figure", flat.includes("is losing CAD $2,400 a month") && !/ to \$/.test(flat), flat.slice(0, 120));
    check("M7c the figure is the scan's and is never worked out again on the page",
      !/computeAssessment|totalLow \+|totalHigh \+|\* 12/.test(strip(read("src/components/client/ClientOffer.tsx"))));
  }
  check("M8 …and prints no derivation, annual figure or per-area figure",
    !part.text.includes(part.o.derivation) && !/a year|\/yr|annual/i.test(part.text) &&
      part.o.leakRows.every((r) => r.monthlyLow === null || r.monthlyLow === part.o.totalLow ||
        !part.text.includes(`CAD $${r.monthlyLow.toLocaleString("en-CA")}–`)));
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
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      [PAYMENT_URL_ENV_VARS.founding]: PAY,
      [PAYMENT_URL_ENV_VARS.standard]: PAY,
    };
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

// ── R · Founding and standard: one switch ───────────────────────────────────
// Proven three ways. In-process with the mode passed in, so both pages are
// checked whatever this machine's env says. By reading the source, for what a
// render cannot show. And in a child process with the env set each way, so the
// switch itself, and which link each mode's Pay button gets, is real.
{
  for (const [raw, want] of [
    [undefined, "founding"], ["", "founding"], ["founding", "founding"], ["standard", "standard"],
    [" Standard ", "standard"], ["STANDARD", "standard"], ["premium", "founding"], ["true", "founding"],
  ] as const) {
    eq(`R1 an offer mode of ${JSON.stringify(raw)} reads as ${want}`, readOfferMode(raw), want);
  }
  eq("R2 the switch is NEXT_PUBLIC_OFFER_MODE", OFFER_MODE_ENV_VAR, "NEXT_PUBLIC_OFFER_MODE");
  eq("R3 the founding fee", FOUNDING_FEE_CAD, 1500);
  eq("R3b the Service Agent", SERVICE_AGENT_CAD, 200);
  eq("R3c the standard build is kept", SETUP_FEE_CAD, 6500);
  eq("R3d the standard monthly is kept", MONTHLY_RETAINER_CAD, 1000);
  eq("R4 founding pays the founding fee", PAY_NOW_CAD.founding, FOUNDING_FEE_CAD);
  eq("R4b standard pays the build only", PAY_NOW_CAD.standard, SETUP_FEE_CAD);
  eq("R5 each mode has its own payment variable",
    `${PAYMENT_URL_ENV_VARS.founding} ${PAYMENT_URL_ENV_VARS.standard}`,
    "NEXT_PUBLIC_PAYMENT_URL_FOUNDING NEXT_PUBLIC_PAYMENT_URL_STANDARD");
  eq("R5b the link in use is the one for the mode that is on", PAYMENT_URL, PAYMENT_URLS[OFFER_MODE]);

  // Each mode's page, with both links on it so the whole close renders.
  const cadOf = (n: number) => `CAD $${n.toLocaleString("en-CA")}`;
  const pageFor = (mode: OfferMode, worst = true) => {
    const o: Built = {
      ...offerFor(worst, {}, mode)!,
      agreement: { label: "Sign the agreement", href: "https://sign.example/x" },
      payment: { label: `Pay ${cadOf(PAY_NOW_CAD[mode])}`, href: "https://pay.example/x" },
    };
    const html = render(o);
    return { o, html, text: seen(html) };
  };
  const f = pageFor("founding");
  const s = pageFor("standard");

  // FOUNDING, top to bottom, in the owner's words: the monthly total, the
  // price card, the two buttons. Three things and nothing else.
  for (const line of [
    `What ${PROSPECT.name} is losing`,
    `${cadOf(f.o.totalLow)} to $${f.o.totalHigh.toLocaleString("en-CA")} a month`,
    "Estimate, not a guarantee.",
    "Founding client",
    "CAD $1,500 one time",
    "No monthly fee.",
    "Every dollar back if you're not happy within 60 days of go-live.",
    "In return: a short video once it's booking you jobs.",
    "No minimum term. Either side can end it on 30 days' notice.",
    "Optional 24/7 Service Agent: CAD $200/month from go-live. Tick it on the agreement if you want it.",
    "Sign the agreement",
    "Pay CAD $1,500",
    "Sign first, then pay.",
  ]) {
    check(`R6 founding says: ${line}`, f.text.includes(line));
  }
  const at = (text: string, parts: string[]) => parts.map((p) => text.indexOf(p));
  const inOrder = (ns: number[]) => ns.every((n, i) => n > -1 && (i === 0 || n > ns[i - 1]));
  check("R7 founding runs the total, the price card, the buttons",
    inOrder(at(f.text, ["Offer for", PROSPECT.name, "ReclaimedHQ", `What ${PROSPECT.name} is losing`, "a month", "Estimate, not a guarantee.", "Founding client", "No monthly fee.", "Service Agent", "Sign the agreement"])));
  check("R7b founding: sign, then pay the founding fee",
    inOrder(at(f.text, ["Sign the agreement", "Pay CAD $1,500", "Sign first, then pay."])) && f.text.trim().endsWith("Sign first, then pay."));
  check("R7c founding: the Service Agent is not part of the payment",
    !/Pay CAD \$1,700|Pay CAD \$200/.test(f.text) && f.text.indexOf("Service Agent") < f.text.indexOf("Sign the agreement"));
  // …and nothing else. It is a document, so it opens with who it is for and
  // who it is from (owner ruling, 2026-12-23: "it should still be a page like
  // document"), but it is the offer and not a record of the call: no intro, no
  // leak rows or pills, no list of what is installed (that is the one-page
  // scope, sent after the call or after payment), no demos, no section numbers,
  // no footer.
  const GONE = /What we found|What's leaking|What we install|What it costs|Ready to start|Built inside your own account|Prepared by|Delivered via|Kickoff/;
  for (const [mode, p] of [["founding", f], ["standard", s]] as const) {
    check(`R7d ${mode}: three things and nothing else`,
      !GONE.test(p.text) && !/<h2|<h3|<footer|<ol|lgp-pill|lgp-list|lgp-foot|lgp-sec/.test(p.html) &&
        (p.html.match(/<ul/g) ?? []).length === (mode === "founding" ? 1 : 0));
    check(`R7g ${mode}: one heading, who it is for, and the mark beside it`,
      (p.html.match(/<header/g) ?? []).length === 1 && (p.html.match(/<h1/g) ?? []).length === 1 &&
        p.html.includes(`<h1 class="lgp-title">${PROSPECT.name}</h1>`) && /class="lgp-brand"><i aria-hidden="true"><\/i>ReclaimedHQ</.test(p.html) &&
        p.text.trim().startsWith("Offer for"));
    eq(`R7e ${mode}: two buttons, the agreement first`,
      Array.from(p.html.matchAll(/<a class="([^"]*)" href="([^"]*)"/g)).map((m) => `${m[1]} ${m[2]}`).join(" | "),
      "lgp-btn https://sign.example/x | lgp-btn is-second https://pay.example/x");
  }
  check("R7f the public page adds nothing around it: no frame, no line under the sheet",
    !/Delivered via|<p\b|border:/.test(strip(read("src/app/p/[publicId]/page.tsx")).split("export default async function")[1] ?? "x<p"));

  // THE STANDARD PRICES ARE NOWHERE IN FOUNDING MODE. The client's own scan
  // figure is theirs and can be any number, so that one line is cut out before
  // the page is searched. The all-clean page and the unpriced page carry no
  // scan figure, so they are searched whole: markup, attributes and stylesheet.
  const STANDARD_PRICE = /6,?500|1,?000/;
  const outsideScan = (html: string) => html.replace(/<div class="lgp-figure">[\s\S]*?<\/div>/, "");
  check("R8 founding: the scan line really was cut for this search", outsideScan(f.html).length < f.html.length);
  check("R8b founding: no standard price outside the client's own scan line", !STANDARD_PRICE.test(outsideScan(f.html)));
  check("R8c founding, all clean: no standard price anywhere in the page", !STANDARD_PRICE.test(pageFor("founding", false).html));
  {
    const inputs = emptyInputs();
    for (const q of LEAKS) inputs.answers[q.id] = q.options.length - 1;
    const unpriced = buildClientOffer({ business: PROSPECT, computed: computeAssessment(inputs), workflowToggles: {} }, "founding")!;
    check("R8d founding, no numbers given: no standard price anywhere in the page",
      !unpriced.priced && !STANDARD_PRICE.test(render(unpriced)));
  }
  const compRaw = read("src/components/client/ClientOffer.tsx");
  const comp = strip(compRaw);
  const standardBranch = /if \(offer\.mode === "standard"\) \{[\s\S]*?\n  \}/.exec(comp)?.[0] ?? "";
  check("R8e the standard prices are read only inside the standard card",
    /setupFeeCad/.test(standardBranch) && /monthlyRetainerCad/.test(standardBranch) &&
      !/setupFeeCad|monthlyRetainerCad|6,?500|1,?000/.test(comp.replace(standardBranch, "")));
  const pageSrc = strip(read("src/app/p/[publicId]/page.tsx"));
  check("R9 the page's metadata carries no price in either mode",
    /generateMetadata/.test(pageSrc) &&
      !/6,?500|1,?000|1,?500|\$\d|_CAD\b|what it costs/i.test(pageSrc), "a link preview is read by whoever it is forwarded to");

  // STANDARD: the same three things, with its own price card.
  for (const line of [
    `What ${PROSPECT.name} is losing`,
    "Estimate, not a guarantee.",
    "CAD $6,500 one-time build",
    "CAD $1,000/month, starting at go-live",
    "Sign the agreement",
    "Pay CAD $6,500",
    "Sign first, then pay.",
  ]) {
    check(`R10 standard says: ${line}`, s.text.includes(line));
  }
  check("R11 standard: no founding terms and no Service Agent line",
    !/Founding client|No monthly fee|Every dollar back|short video|minimum term|Service Agent|CAD \$1,500|CAD \$200/.test(s.text));
  check("R11b standard: the Pay button takes the build only",
    inOrder(at(s.text, ["CAD $1,000/month", "Sign the agreement", "Pay CAD $6,500", "Sign first, then pay."])) && !/Pay CAD \$(7,500|1,000)/.test(s.text));
  {
    const lossOf = (html: string) => /<section><div class="lgp-eyebrow">[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
    check("R12 the monthly total is the same block in both modes, word for word", lossOf(f.html).length > 80 && lossOf(s.html) === lossOf(f.html));
  }

  // The rules that hold in both.
  for (const [mode, p] of [["founding", f], ["standard", s]] as const) {
    // The install list that named it is gone, so the page no longer names
    // what is bought at all; the rule that it is never the other phrase stays.
    check(`R13 ${mode}: never says AI system`, !/AI system/i.test(p.html));
    check(`R14 ${mode}: one price card, and no rows or math anywhere`,
      (p.html.match(/class="lgp-price"/g) ?? []).length === 1 && !/<table|lgp-row|lgp-total/.test(p.html));
  }
  const css = /const CSS = `([\s\S]*?)`;/.exec(compRaw)?.[1] ?? "";
  check("R15 no monospace font on the page",
    css.length > 500 && !/mono|Menlo|Consolas|Courier/i.test(css) && !/mono/i.test(comp), "the stylesheet names a monospace face");
  check("R16 no offer source says AI system",
    !/AI system/i.test(comp + strip(read("src/lib/client-offer.ts")) + pageSrc));

  // Only the offer reads the mode. The calculator, the scan and the CRM deal
  // values keep the standard figures, whatever the offer page is showing.
  const NEW = /OFFER_MODE|FOUNDING_FEE_CAD|SERVICE_AGENT_CAD|PAY_NOW_CAD/;
  eq("R17 the mode is read by the offer and nothing else",
    filesUnder("src").filter((rel) => NEW.test(strip(read(rel)))).sort().join(" "),
    ["src/lib/client-offer.ts", "src/lib/constants.ts", "src/lib/share-link.ts"].join(" "));
  for (const rel of ["src/app/api/crm/route.ts", "src/lib/crm-rollup.ts"]) {
    check(`R17b ${rel} still values a deal at the standard monthly`, /dealValue \|\| MONTHLY_RETAINER_CAD/.test(strip(read(rel))));
  }
  // The single link the two replaced is retired: nothing may read it.
  eq("R18 nothing in src reads the retired payment variable",
    filesUnder("src").filter((rel) => /NEXT_PUBLIC_PAYMENT_URL(?![_A-Z])/.test(strip(read(rel)))).join(" "), "");

  // THE SWITCH ITSELF, in a child process. The retired variable is set in
  // every run, to prove it is ignored.
  const F = "https://pay.example/founding";
  const S = "https://pay.example/standard";
  const OLD = "https://pay.example/retired";
  type ModeProbe = {
    mode: string; offerMode: string; payHref: string | null; payLabel: string | null;
    hrefs: string[]; seen: string; standardPriceInHtml: boolean; problems: string[];
  };
  const modeProbe = (label: string, mode: string | undefined, links: { founding?: string; standard?: string }): ModeProbe | null => {
    const env: NodeJS.ProcessEnv = { ...process.env, NEXT_PUBLIC_PAYMENT_URL: OLD };
    const put = (key: string, value: string | undefined) => {
      if (value === undefined) delete env[key];
      else env[key] = value;
    };
    put(OFFER_MODE_ENV_VAR, mode);
    put(PAYMENT_URL_ENV_VARS.founding, links.founding);
    put(PAYMENT_URL_ENV_VARS.standard, links.standard);
    const r = spawnSync(process.execPath, [...process.execArgv, __filename, "--mode-probe"], { env, encoding: "utf8" });
    const last = (r.stdout ?? "").trim().split("\n").pop() ?? "";
    try {
      return JSON.parse(last) as ModeProbe;
    } catch {
      failures.push(`R19 the ${label} probe did not run — ${r.stderr || r.error}`);
      return null;
    }
  };
  const unset = modeProbe("mode-unset", undefined, { founding: F, standard: S });
  const standard = modeProbe("standard", "standard", { founding: F, standard: S });
  const odd = modeProbe("unknown-mode", "premium", { founding: F, standard: S });
  const noFounding = modeProbe("founding-without-its-link", "founding", { standard: S });
  const noStandard = modeProbe("standard-without-its-link", "standard", { founding: F });
  if (unset && standard && odd && noFounding && noStandard) {
    eq("R20 with no mode set, the offer is the founding one", `${unset.mode} ${unset.offerMode}`, "founding founding");
    eq("R20b …its Pay button goes to the founding link", unset.payHref, F);
    eq("R20c …and names the founding fee", unset.payLabel, "Pay CAD $1,500");
    check("R20d …the standard link and the retired link are on no button",
      unset.hrefs.includes(F) && !unset.hrefs.includes(S) && !unset.hrefs.includes(OLD), unset.hrefs.join(" "));
    check("R20e …and the standard prices are nowhere in the page", !unset.standardPriceInHtml && /CAD \$1,500 one time/.test(unset.seen));
    eq("R20f …with nothing for the pre-send check to say", unset.problems.join(" | "), "");

    eq("R21 NEXT_PUBLIC_OFFER_MODE=standard switches the offer", `${standard.mode} ${standard.offerMode}`, "standard standard");
    eq("R21b …its Pay button goes to the standard link", standard.payHref, S);
    eq("R21c …and takes the build only", standard.payLabel, "Pay CAD $6,500");
    check("R21d …the founding link and the retired link are on no button",
      standard.hrefs.includes(S) && !standard.hrefs.includes(F) && !standard.hrefs.includes(OLD), standard.hrefs.join(" "));
    check("R21e …and the page shows the build and the monthly",
      standard.seen.includes("CAD $6,500 one-time build") && standard.seen.includes("CAD $1,000/month, starting at go-live") &&
        !/Founding client|Service Agent/.test(standard.seen));

    eq("R22 a mode it does not know is the founding offer", `${odd.mode} ${odd.payHref}`, `founding ${F}`);

    // No link for the mode that is on: no Pay button, and the operator is told
    // which variable. The other mode's link is never borrowed.
    eq("R23 founding with no founding link: no payment on the offer", noFounding.payHref, null);
    check("R23b …no Pay button, and no borrowed link",
      !/Pay CAD/.test(noFounding.seen) && !noFounding.hrefs.includes(S) && !noFounding.hrefs.includes(OLD), noFounding.hrefs.join(" "));
    check("R23c …and the pre-send check names the founding variable",
      noFounding.problems.includes(paymentUnset("founding")) && paymentUnset("founding").includes(PAYMENT_URL_ENV_VARS.founding) &&
        paymentUnset("founding").includes("Pay CAD $1,500"), noFounding.problems.join(" | "));
    eq("R24 standard with no standard link: no payment on the offer", noStandard.payHref, null);
    check("R24b …no Pay button, and no borrowed link",
      !/Pay CAD/.test(noStandard.seen) && !noStandard.hrefs.includes(F) && !noStandard.hrefs.includes(OLD), noStandard.hrefs.join(" "));
    check("R24c …and the pre-send check names the standard variable",
      noStandard.problems.includes(paymentUnset("standard")) && paymentUnset("standard").includes(PAYMENT_URL_ENV_VARS.standard) &&
        paymentUnset("standard").includes("Pay CAD $6,500"), noStandard.problems.join(" | "));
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
