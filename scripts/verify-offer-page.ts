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
//   R. FOUNDING AND STANDARD are one switch: each mode has its own price,
//      its own payment link and its own Pay button, and in founding mode the
//      standard prices appear nowhere on the page or in its metadata. The page
//      is a letter on one white sheet, in the owner's exact words, addressed to
//      the owner by a first name that is never guessed.
//   T. Copy link, Download (a one-page PDF that says what the page says) and
//      the small "See your answers" button.
//   U. The second document: the saved calculator, read only.
//   V. The owner's name is typed beside the offer link, and nothing guesses it.
//
// The money law on this page lives in verify-phase4 sections H and J — it is a
// law about every prospect-facing surface, not about this one page, so it stays
// where the other surfaces are checked rather than being copied here.

import { spawnSync } from "child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { inflateSync } from "zlib";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { buildClientOffer, readComputed } from "../src/lib/client-offer";
import { firstNameOf } from "../src/lib/first-name";
import { updateBusinessSchema } from "../src/lib/validations";
import { ClientOffer } from "../src/components/client/ClientOffer";
import { ClientCalculator } from "../src/components/client/ClientCalculator";
import { buildCalculatorSheet } from "../src/lib/calculator-sheet";
import { offerPdf, offerPdfFilename } from "../src/lib/offer-pdf";
import { OFFER_FONTS } from "../src/lib/offer-fonts";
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
  FOUNDER,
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
  SETUP_FEE_CAD,
  SIGNATURE_IMAGE_PATH,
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
function offerFor(worst: boolean, toggles: unknown = {}, mode: OfferMode = OFFER_MODE, ownerName: string | null = null) {
  return buildClientOffer({ business: { ...PROSPECT, ownerName }, computed: assessment(worst), workflowToggles: toggles }, mode);
}
type Built = NonNullable<ReturnType<typeof buildClientOffer>>;
const render = (o: Built): string => renderToStaticMarkup(createElement(ClientOffer, { offer: o }));
/** What a reader sees: tags and the stylesheet out, React's escapes read back. */
const seen = (html: string): string =>
  html
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    // React's <!-- --> text separators are not a gap a reader sees.
    .replace(/<!--[\s\S]*?-->/g, "")
    // Bold is weight, not a gap: "<strong>Kevin Ghai</strong>, Founder".
    .replace(/<\/?strong>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
/** The markup alone, without the stylesheet that ships inside it. */
const markup = (html: string): string => html.replace(/<style[\s\S]*?<\/style>/g, "");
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
  check("E3 with neither link set there is no button row at all",
    !/class="lgp-close"|class="lgp-btn/.test(bare) && !/Sign the agreement|Pay \$/.test(bareVisible) &&
      Array.from(bare.matchAll(/<a [^>]*href="([^"]*)"/g)).map((m) => m[1]).join(" ") === `tel:${FOUNDER.tel}`);
  check("E3a …and the frame still closes by saying what they are emailed after paying",
    seen(bare).includes("After you pay, we email you one page that lists everything we're building for you. You run your business."));
  check("E3b …and no env var name or placeholder reaches the client",
    !/LINK NOT SET|not set/i.test(bareVisible + visible) && !/NEXT_PUBLIC_/.test(bare + html));
  const onlyPay = render({ ...o, agreement: undefined, payment: { label: "Pay $1,500 CAD", href: "https://pay.example/x" } });
  check("E3c one link set renders that button alone",
    /href="https:\/\/pay\.example\/x"/.test(onlyPay) && !/Sign the agreement/.test(onlyPay) &&
      !/LINK NOT SET|not set/i.test(onlyPay.replace(/<[^>]+>/g, " ")) && !/NEXT_PUBLIC_/.test(onlyPay));
  check("E3d …and a button on its own carries no step number",
    seen(onlyPay).includes(" Pay $1,500 CAD ") && !/Sign the agreement|\b[12]\. /.test(seen(onlyPay)), seen(onlyPay).slice(-200));
  const comp = strip(read("src/components/client/ClientOffer.tsx"));
  check("E4 the component has no placeholder branch left to render", !/LINK NOT SET|missingEnvVar/.test(comp));
  // …and the operator is told instead, naming the button that is missing.
  const problems = preSendProblems(null);
  check("E5 the pre-send check names every missing closing button",
    (Boolean(AGREEMENT_URL) || problems.some((p) => p.includes("Sign the agreement"))) &&
      (Boolean(PAYMENT_URL) || problems.some((p) => /Pay \$[\d,]+ CAD/.test(p) && p.includes(PAYMENT_URL_ENV_VAR))),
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
  // With nothing lost there is no total to state, so the all-clean page is the
  // same letter without that block.
  check("H5 the all-clean page is still the price", (html.match(/class="lgp-price"/g) ?? []).length === 1);
  // The price is the mode's: founding shows the founding fee, standard the build.
  for (const mode of ["founding", "standard"] as const) {
    const text = seen(render(offerFor(false, {}, mode)!));
    const want = `We fix it for $${PAY_NOW_CAD[mode].toLocaleString("en-CA")} One payment`;
    check(`H6 the ${mode} page still renders its price`, text.includes(want), want);
  }
  check("H7 it does not read as a failure", !/error|failed|unavailable/i.test(html.replace(/<[^>]+>/g, " ")));
  check("H8 it states no loss it did not find", !/losing about|Our estimate/.test(seen(html)));
  check("H9 …with no pills and no total", !/class="lgp-pill|class="lgp-big"|class="lgp-loss"/.test(html));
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
  const usd = (n: number) => `$${n.toLocaleString("en-CA")}`;
  // Each mode's own prices, and nothing else with a dollar sign on it.
  const PRICES: Record<OfferMode, string[]> = {
    founding: [usd(FOUNDING_FEE_CAD)],
    standard: [usd(SETUP_FEE_CAD), usd(MONTHLY_RETAINER_CAD)],
  };
  for (const mode of ["founding", "standard"] as const) {
    const text = seen(render({ ...o, mode }));
    const figures = (text.match(/\$\s?[\d,]+/g) ?? []).map((f) => f.replace(/\s/g, "").replace(/,$/, ""));
    check(`I6 the only dollar figures on the ${mode} page are that offer's prices`,
      figures.length > 0 && figures.every((f) => PRICES[mode].includes(f)), figures.join(" "));
  }
  const visible = seen(render(o));
  check("I7 no total without a total", !/is losing|Our estimate|What that adds up to|Estimated/.test(visible) && !/class="lgp-big is-loss"/.test(render(o)));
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
    // The letter is to the owner. It names no business, trade or city.
    check("L3 the page names no business, trade or city",
      !seen(page).includes("Crangle Roofing") && !/Offer for|Toronto|Roofing/.test(seen(page)) && seen(page).includes("Welcome."));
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
  const total = `$${part.o.totalLow.toLocaleString("en-CA")}`;
  const range = `${total} to $${part.o.totalHigh.toLocaleString("en-CA")} a month`;
  check("M7 a priced sheet states the monthly range once, from the scan",
    part.o.priced && part.o.totalHigh > part.o.totalLow &&
      part.text.includes(`Right now, you're losing about ${range} Our estimate, from the numbers you gave us.`) &&
      (part.text.match(/losing about/g) ?? []).length === 1, range);
  {
    // One figure, not a range, when the scan's low and high are the same.
    const flat = seen(render({ ...part.o, totalLow: 2400, totalHigh: 2400 }));
    check("M7b a total that is one figure is written as one figure", flat.includes("you're losing about $2,400 a month") && !/\$2,400 to /.test(flat), flat.slice(0, 120));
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
  eq("R3b the Service Agent is off the offer, constant and all",
    filesUnder("src").filter((rel) => /SERVICE_AGENT|serviceAgent|Service Agent/.test(read(rel))).join(" "), "");
  eq("R3c the standard build is kept", SETUP_FEE_CAD, 6500);
  eq("R3d the standard monthly is kept", MONTHLY_RETAINER_CAD, 1000);
  eq("R4 founding pays the founding fee", PAY_NOW_CAD.founding, FOUNDING_FEE_CAD);
  eq("R4b standard pays the build only", PAY_NOW_CAD.standard, SETUP_FEE_CAD);
  eq("R5 each mode has its own payment variable",
    `${PAYMENT_URL_ENV_VARS.founding} ${PAYMENT_URL_ENV_VARS.standard}`,
    "NEXT_PUBLIC_PAYMENT_URL_FOUNDING NEXT_PUBLIC_PAYMENT_URL_STANDARD");
  eq("R5b the link in use is the one for the mode that is on", PAYMENT_URL, PAYMENT_URLS[OFFER_MODE]);

  // Each mode's page, with both links on it so the whole close renders, and
  // an owner on file so the two lines that carry the first name do.
  const usd = (n: number) => `$${n.toLocaleString("en-CA")}`;
  const pageFor = (mode: OfferMode, worst = true, ownerName: string | null = "Dana Whitlock") => {
    const o: Built = {
      ...offerFor(worst, {}, mode, ownerName)!,
      agreement: { label: "Sign the agreement", href: "https://sign.example/x" },
      payment: { label: `Pay ${usd(PAY_NOW_CAD[mode])} CAD`, href: "https://pay.example/x" },
    };
    const html = render(o);
    return { o, html, text: seen(html).trim() };
  };
  const f = pageFor("founding");
  const s = pageFor("standard");

  // THE WHOLE PAGE, WORD FOR WORD (owner's wording, 2026-12-23: "Exact wording,
  // centred, in this order, nothing else"). The banner, what they are losing,
  // the price with its two buttons, what they get, and the sign-off. Each page
  // is compared whole, so a word added anywhere fails it.
  const LOSS = (o: Built) =>
    `Right now, you're losing about ${usd(o.totalLow)} to ${usd(o.totalHigh)} a month Our estimate, from the numbers you gave us.`;
  const PRICE: Record<OfferMode, string[]> = {
    founding: [
      "$1,500", "One payment. No monthly fee.", "Not happy in the first 60 days of using it? You get every dollar back.",
      "1. Sign the agreement", "2. Pay $1,500 CAD",
    ],
    standard: ["$6,500", "One payment, then $1,000 a month once it's switched on.", "1. Sign the agreement", "2. Pay $6,500 CAD"],
  };
  const wholePage = (mode: OfferMode, o: Built, first: string | null, loss = true): string =>
    [
      "ReclaimedHQ", first ? `Welcome, ${first}.` : "Welcome.",
      ...(loss ? [LOSS(o)] : []),
      "We fix it for", ...PRICE[mode],
      "After you pay, we email you one page that lists everything we're building for you.",
      "You run your business. We take care of the rest.",
      "We build it for you", "Set up and tested before it's switched on, in about two weeks.",
      "We show you around", "One call together. You also get a mobile app and a CRM to see every lead.",
      "We look after it", "We watch it, fix it, and send you a report every month.",
      first ? `It will be a pleasure looking after you, ${first}.` : "It will be a pleasure looking after you.",
      "If you need anything, call or text me directly.",
      // The signature, then who signed.
      "Kevin Ghai", "Kevin Ghai, Founder · 905-483-7430",
    ].join(" ");
  eq("R6 founding: the page says exactly this, in this order, and nothing else", f.text, wholePage("founding", f.o, "Dana"));
  eq("R10 standard: the page says exactly this, in this order, and nothing else", s.text, wholePage("standard", s.o, "Dana"));
  check("R6b the range on it is the scan's own, low then high", f.o.priced && f.o.totalHigh > f.o.totalLow && f.o.totalLow > 0);
  // The all-clean sheet and the sheet with no numbers leave the loss out, and
  // the rest of the page is word for word the same.
  eq("R6c founding, nothing lost: the same page without the loss", pageFor("founding", false).text, wholePage("founding", f.o, "Dana", false));
  eq("R10c standard, nothing lost: the same page without the loss", pageFor("standard", false).text, wholePage("standard", s.o, "Dana", false));
  {
    // THE FIRST NAME IS THE OWNER'S, AND IS NEVER GUESSED ("Never guess a
    // name"). No owner on file, or a name with no plain first name in it, and
    // the page says "Welcome." and signs off without one.
    const nameless = pageFor("founding", true, null);
    eq("R6d with no owner on file the page says Welcome. and signs off without a name", nameless.text, wholePage("founding", nameless.o, null));
    const surnameFirst = pageFor("standard", true, "Whitlock, Dana");
    eq("R6e …and so does an owner whose first name cannot be read off plainly", surnameFirst.text, wholePage("standard", surnameFirst.o, null));
    for (const [raw, want] of [
      ["Dana Whitlock", "Dana"], ["  Dana   Whitlock ", "Dana"], ["Dana", "Dana"], ["Dr. Maya Chen", "Maya"], ["Jean-Luc Roy", "Jean-Luc"],
      ["Zoë Brandt", "Zoë"], ["Dr. Chen", null], ["Mr Whitlock", null], ["Whitlock, Dana", null], ["D. Whitlock", null],
      ["The Whitlocks", null], ["12 Plumbing", null], ["", null], ["   ", null], [null, null], [undefined, null],
    ] as const) {
      eq(`R6f the first name in ${JSON.stringify(raw)}`, firstNameOf(raw), want);
    }
    const compSrc = strip(read("src/components/client/ClientOffer.tsx"));
    check("R6g the only name on the page is the owner's first name: the business is not named",
      !f.text.includes(PROSPECT.name) && !/business\.name/.test(compSrc) && /offer\.business\.ownerFirstName/.test(compSrc));
    check("R6h every place the offer is built hands it the owner on file",
      ["src/app/p/[publicId]/page.tsx", "src/app/p/[publicId]/pdf/route.ts"].every(
        (rel) => /ownerName: true/.test(read(rel)) && /ownerName: row\.business\.ownerName,/.test(read(rel))
      ) && /ownerName: business\.ownerName,/.test(read("src/app/(dashboard)/call/[businessId]/page.tsx")));
    // The sign-off: who signs, and a number that dials when it is tapped.
    eq("R6i the founder line", `${FOUNDER.name}, ${FOUNDER.title} · ${FOUNDER.phone} ${FOUNDER.tel}`, "Kevin Ghai, Founder · 905-483-7430 +19054837430");
    check("R6j the number under the signature dials",
      /<strong>Kevin Ghai<\/strong>, (?:<!-- -->)?Founder(?:<!-- -->)? · <a href="tel:\+19054837430">905-483-7430<\/a>/.test(f.html), f.html.slice(-260));
    // The only handwriting is the signature: the picture when the file is
    // there, the founder's name in the handwriting face until then.
    eq("R6k the signature is the picture exactly when the picture exists",
      SIGNATURE_IMAGE_PATH, existsSync(join(ROOT, "public/brand/signature.png")) ? "/brand/signature.png" : null);
    check("R6l …and until then it is the name in the handwriting face",
      SIGNATURE_IMAGE_PATH !== null || /<p class="lgp-sign">Kevin Ghai<\/p>/.test(f.html));
    const layout = read("src/app/layout.tsx");
    check("R6m the handwriting face is loaded for it, and only fetched where it is used",
      /Mrs_Saint_Delafield\(\{[^}]*variable: "--font-signature"[^}]*preload: false/.test(layout) && /\$\{signature\.variable\}/.test(layout));
  }
  check("R11 standard: no money-back line, no founding price",
    !/every dollar back|Not happy|No monthly fee|\$1,500/.test(s.text));
  // The currency is said once, on the button that takes the money, after the
  // figure. Nothing else on the page carries it.
  for (const [mode, p, pay] of [["founding", f, "2. Pay $1,500 CAD"], ["standard", s, "2. Pay $6,500 CAD"]] as const) {
    check(`R7c ${mode}: CAD is on the Pay button and nowhere else`, (p.text.match(/CAD/g) ?? []).length === 1 && p.text.includes(pay));
  }

  // What was taken off on 2026-12-23 stays off, in both modes: the title, the
  // founding label, the three terms, the Service Agent line, the old small
  // print, and everything that came off before it.
  const GONE = /Offer for|Founding client|Service Agent|short video|minimum term|notice|Sign first|Estimate, not a guarantee|What .{1,60} is losing|one-time build|go-live|one-page scope|What we found|What's leaking|What we install|What it costs|Ready to start|Built inside your own account|Prepared by|Delivered via|Kickoff|is losing about|To fix it, you pay|\$[\d,]+ once|starting the day/;
  for (const [mode, p] of [["founding", f], ["standard", s]] as const) {
    check(`R7d ${mode}: nothing that was taken off is back`,
      !GONE.test(p.text) && !/<footer|<ul|<ol|<li|<table|lgp-pill|lgp-list|lgp-terms|lgp-title|lgp-eyebrow|lgp-foot|lgp-sec|lgp-part/.test(markup(p.html)));
    check(`R7g ${mode}: it opens with the header: the band, the logo in its seal, the name and the welcome`,
      /<div class="lgp-doc"><header class="lgp-banner"><div class="lgp-band" aria-hidden="true"><\/div><div class="lgp-seal" aria-hidden="true"><i><\/i><\/div><p class="lgp-brand">ReclaimedHQ<\/p><h1 class="lgp-welcome">Welcome, Dana\.<\/h1><\/header>/.test(p.html) &&
        p.text.startsWith("ReclaimedHQ Welcome, Dana. "));
    check(`R7h ${mode}: the five blocks, in order, with both buttons inside the frame`,
      /<header class="lgp-banner">[\s\S]*<section class="lgp-loss">[\s\S]*<div class="lgp-frame"><section class="lgp-price">[\s\S]*<section class="lgp-rest">[\s\S]*<section class="lgp-end">/.test(markup(p.html)) &&
        /<section class="lgp-price">(?:(?!<\/section>)[\s\S])*class="lgp-btn"(?:(?!<\/section>)[\s\S])*class="lgp-btn is-second"(?:(?!<\/section>)[\s\S])*<\/section>/.test(markup(p.html)));
    eq(`R7e ${mode}: two buttons, the agreement first`,
      Array.from(p.html.matchAll(/<a class="(lgp-btn[^"]*)" href="([^"]*)"/g)).map((m) => `${m[1]} ${m[2]}`).join(" | "),
      "lgp-btn https://sign.example/x | lgp-btn is-second https://pay.example/x");
  }
  check("R7f the public page adds nothing around it: no frame, no line under it",
    !/Delivered via|<p\b|border:/.test(strip(read("src/app/p/[publicId]/page.tsx")).split("export default async function")[1] ?? "x<p"));

  // THE STANDARD PRICES ARE NOWHERE IN FOUNDING MODE. The client's own scan
  // figure is theirs and can be any number, so that one line is cut out before
  // the page is searched. The all-clean page and the unpriced page carry no
  // scan figure, so they are searched whole: markup, attributes and stylesheet.
  const STANDARD_PRICE = /6,?500|1,?000/;
  const outsideScan = (html: string) => html.replace(/<p class="lgp-big">[\s\S]*?<\/p>/, "");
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
  check("R8e the standard prices are read only inside the standard block",
    /setupFeeCad/.test(standardBranch) && /monthlyRetainerCad/.test(standardBranch) &&
      !/setupFeeCad|monthlyRetainerCad|6,?500|1,?000/.test(comp.replace(standardBranch, "")));
  const pageSrc = strip(read("src/app/p/[publicId]/page.tsx"));
  check("R9 the page's metadata carries no price in either mode",
    /generateMetadata/.test(pageSrc) &&
      !/6,?500|1,?000|1,?500|\$\d|_CAD\b|what it costs/i.test(pageSrc), "a link preview is read by whoever it is forwarded to");
  // Owner ruling, 2026-12-23, of a tab that read "<business> \u2014 conversion
  // recovery": "no added text for this page. just business name".
  check("R9b the tab's title is the business name and nothing else",
    /const title = row\.business\.name;/.test(pageSrc) && /return \{\s*title,\s*description,/.test(pageSrc) &&
      !/conversion recovery|title: `/.test(pageSrc));
  // What a phone shows when the link is texted. Unset, a page takes the one the
  // whole site shares, which is written for our own app ("Generate AI
  // systems\u2026"): never words for a client's partner to read.
  for (const [label, src] of [["the offer", pageSrc], ["the answers", strip(read("src/app/p/[publicId]/calculator/page.tsx"))]] as const) {
    check(`R9c ${label}: the link preview is the page's own two lines, not the site's`,
      /keywords: null,/.test(src) && /openGraph: \{ title, description, type: "website" \},/.test(src) &&
        /twitter: \{ card: "summary", title, description \},/.test(src) && !/AI system/i.test(src));
  }
  {
    const lossOf = (html: string) => /<section class="lgp-loss">[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
    check("R12 the monthly total is the same block in both modes, word for word", lossOf(f.html).length > 80 && lossOf(s.html) === lossOf(f.html));
  }

  // The rules that hold in both.
  for (const [mode, p] of [["founding", f], ["standard", s]] as const) {
    // The page does not name what is bought at all; the rule that it is never
    // the other phrase stays.
    check(`R13 ${mode}: never says AI system`, !/AI system/i.test(p.html));
    check(`R14 ${mode}: one price, and no rows or math anywhere`,
      (p.html.match(/class="lgp-price"/g) ?? []).length === 1 && (p.html.match(/class="lgp-amount"/g) ?? []).length === 1 &&
        !/<table|lgp-row|lgp-total/.test(markup(p.html)));
  }
  const css = /const CSS = `([\s\S]*?)`;/.exec(compRaw)?.[1] ?? "";
  check("R15 no monospace font on the page",
    css.length > 500 && !/mono|Menlo|Consolas|Courier/i.test(css) && !/mono/i.test(comp), "the stylesheet names a monospace face");
  // A LETTER ON ONE WHITE SHEET, IN BLACK, WHITE AND GOLD. The sheet is the
  // owner's ruling (2026-12-23: "It must read as a DOCUMENT: one white sheet with
  // square corners, like a printed letter."). The look on it is the one he picked
  // the same day from the options drawn for him ("b3 is the one"), with his one
  // change: "dont add this gold line inbetween the white and the blackheader.
  // just black to white". Read off the stylesheet the page ships.
  const rule = (selector: string): string =>
    new RegExp(`${selector.replace(/[.+]/g, "\\$&")} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";
  const token = (name: string): string => new RegExp(`--${name}:(#[0-9A-Fa-f]{6,8});`).exec(css)?.[1] ?? "";
  check("R15b the offer is one white sheet, 860 wide, on a tinted ground",
    token("paper") === "#FFFFFF" && /background:var\(--paper\)/.test(rule(".lgp .lgp-doc")) && /border:1px solid var\(--edge\)/.test(rule(".lgp .lgp-doc")) &&
      /max-width:860px/.test(rule(".lgp .lgp-doc")) && /background:var\(--ground\)/.test(rule(".lgp")));
  check("R15b1 …a sheet, not a card: no shadow, no gradient, and the one round thing on it is the seal",
    !/box-shadow|gradient/.test(css) &&
      Array.from(css.matchAll(/([^{}]+)\{[^{}]*border-radius[^{}]*\}/g)).map((m) => m[1].trim()).join(" | ") === ".lgp .lgp-seal | .lgp .lgp-seal i");
  eq("R15b1b …and no tinted boxes: the only fills are the ground, the paper, the black of the band and the logo, and the Sign button",
    Array.from(new Set(css.match(/background:[^;}]+/g) ?? [])).sort().join(" | "),
    ["background:none", "background:var(--accent)", "background:var(--ground)", "background:var(--ink)", "background:var(--paper)"].join(" | "));
  check("R15b2 …and the two buttons sit side by side where there is room, one over the other on a phone",
    /\.lgp-close \{[^}]*grid-template-columns:repeat\(auto-fit,minmax\(min\(240px,100%\),1fr\)\)/.test(css));
  // TWO FACES. The words are in Inter. The welcome, the two figures and the
  // headings are in Cinzel's carved capitals, which is where the look he picked
  // comes from. No italics, no tabular figures. The one other face is the
  // signature's.
  check("R15b3 the words are set in Inter, everything centred",
    /font-family:var\(--font-sans\),'Inter'/.test(rule(".lgp")) && /text-align:center/.test(rule(".lgp")) &&
      /font-variant-numeric:proportional-nums/.test(rule(".lgp")));
  eq("R15b3a the welcome, the two figures, the headings and the answers' total are in the carved capitals",
    Array.from(css.matchAll(/([^{}]+)\{[^{}]*font-family:var\(--crest\)[^{}]*\}/g)).map((m) => m[1].replace(/\/\*[\s\S]*?\*\//g, "").trim()).join(" | "),
    ".lgp .lgp-welcome | .lgp .lgp-big | .lgp .lgp-amount | .lgp .lgp-rest h2 | .lgp .lgp-col h3 | .lgp .lgp-sum-fig");
  check("R15b3a2 …which is Cinzel, loaded for the page",
    /--crest:var\(--font-crest\),'Cinzel','Times New Roman',serif;/.test(rule(".lgp")) &&
      /Cinzel\(\{[^}]*variable: "--font-crest"/.test(read("src/app/layout.tsx")) && /\$\{crest\.variable\}/.test(read("src/app/layout.tsx")));
  eq("R15b3b …and the only other face on the page is the signature's",
    Array.from(new Set((css.match(/font-family:(?!inherit)[^;]+/g) ?? []).map((d) => d.split(",")[0]))).sort().join(" | "),
    "font-family:var(--crest) | font-family:var(--font-sans) | font-family:var(--font-signature)");
  check("R15b3c no italics, no tabular figures, and the old serif is not back",
    !/font-serif|Source Serif|Georgia|italic|oblique|tabular-nums/i.test(css) && !/font-serif|italic|<em\b/.test(comp));
  eq("R15b3d the weights are 500, 600 and 700 (the signature's face has only its own)",
    Array.from(new Set(css.replace(/\.lgp \.lgp-end \.lgp-sign \{[^}]*\}/, "").match(/font-weight:\d+/g) ?? [])).sort().join(" "),
    "font-weight:500 font-weight:600 font-weight:700");
  check("R15b3e headings are weight 600", /\.lgp h1, \.lgp h2 \{ font-weight:600; \}/.test(css));
  check("R15b4 the sheet is as tall as the screen it is opened on",
    /flex:1 1 auto/.test(rule(".lgp")) && /flex:1 1 auto/.test(rule(".lgp .lgp-doc")) &&
      /minHeight: "100vh", display: "flex", flexDirection: "column"/.test(pageSrc));
  check("R15b5 the header is a black band the full width of the sheet, straight into the white: no line under it",
    token("ink") === "#111111" && /align-self:stretch; height:\d+px; background:var\(--ink\);/.test(rule(".lgp .lgp-band")) &&
      !/border/.test(rule(".lgp .lgp-band")) && !/border|background/.test(rule(".lgp .lgp-banner")) && /padding:0 0 \d+px/.test(rule(".lgp .lgp-doc")));
  check("R15b5b the logo sits in a gold seal, half on the band, and a gold line closes the header under the welcome",
    token("gold") === "#C9A961" && /margin-top:-52px; width:104px; height:104px;/.test(rule(".lgp .lgp-seal")) &&
      /border:1px solid var\(--gold\); border-radius:50%/.test(rule(".lgp .lgp-seal")) &&
      /border:1px solid var\(--gold\); border-radius:50%/.test(rule(".lgp .lgp-seal i")) &&
      /background:var\(--ink\); -webkit-mask:url\(\/brand\/reclaimedhq\.png\)/.test(rule(".lgp .lgp-seal i::before")) &&
      /border-top:1px solid var\(--gold\)/.test(rule(".lgp .lgp-banner::after")));
  check("R15b6 the price sits inside a black line with a gold line inside it, square and white",
    token("gold-soft") === "#E3D6B4" && /border:2px solid var\(--ink\)/.test(rule(".lgp .lgp-frame")) &&
      /border:1px solid var\(--gold\)/.test(rule(".lgp .lgp-price")) && !/background/.test(rule(".lgp .lgp-frame") + rule(".lgp .lgp-price")));
  {
    // The price is the biggest text on the page. The signature is handwriting,
    // sized by its flourishes, so it is not measured against it.
    const sizes = Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g))
      .map((m) => ({ sel: m[1].trim(), px: Number(/font-size:(?:clamp\([^,]+,[^,]+,)?([\d.]+)px/.exec(m[2])?.[1] ?? 0) }))
      .filter((r) => r.px > 0 && !/lgp-sign/.test(r.sel));
    const amount = Math.max(0, ...sizes.filter((r) => /lgp-amount/.test(r.sel)).map((r) => r.px));
    const next = Math.max(0, ...sizes.filter((r) => !/lgp-amount/.test(r.sel)).map((r) => r.px));
    check("R15b7 the price is the biggest text on the page", amount > next && next > 0, `${amount}px against ${next}px`);
  }
  check("R15b8 three plain columns with a thin gold line between them, one column on a phone",
    /grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/.test(rule(".lgp .lgp-cols")) && /border-left:1px solid var\(--gold-soft\)/.test(rule(".lgp .lgp-col + .lgp-col")) &&
      /@media \(max-width: 640px\) \{[\s\S]*\.lgp \.lgp-cols \{[^}]*grid-template-columns:1fr;/.test(css) && !/background|border:/.test(rule(".lgp .lgp-col")));
  check("R15b9 a thin gold line, then the sign-off", /border-top:1px solid var\(--gold-soft\)/.test(rule(".lgp .lgp-end")));
  check("R15b10 Sign is solid gold with white text; Pay is white with gold text and a gold border",
    token("accent") === "#8C6F38" && token("accent-text") === "#7E6229" &&
      /background:var\(--accent\); color:var\(--paper\); border:2px solid var\(--accent\)/.test(rule(".lgp .lgp-btn")) &&
      /background:var\(--paper\); color:var\(--accent-text\)/.test(rule(".lgp .lgp-btn.is-second")));
  check("R15b11 the two small labels are gold capitals with a short gold line each side",
    /text-transform:uppercase; color:var\(--accent-text\)/.test(rule(".lgp .lgp-lead")) &&
      /width:44px; border-top:1px solid var\(--gold\)/.test(rule(".lgp .lgp-lead::before, .lgp .lgp-lead::after")));
  {
    // BLACK, WHITE AND GOLD. The white, the golds of the buttons and the green
    // are the calculator's own, read off its stylesheet and not typed in here, so
    // the two cannot drift apart. The black, the grey and the ground are this
    // page's: the look the owner picked is black and white, not the calculator's
    // warm ink.
    const calc = read("src/app/(present)/library/[id]/calculator/page.tsx");
    const triple = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(" ");
    const ours = (name: string) => new RegExp(`--${name}:(#[0-9A-Fa-f]{6});`).exec(css)?.[1] ?? "#000000";
    const SAME: [string, string][] = [["paper", "surface"], ["accent", "accent"], ["accent-text", "accent-text"], ["good", "clean"]];
    const off = SAME.filter(([mine, theirs]) => !calc.includes(`--${theirs}:${triple(ours(mine))};`)).map(([mine]) => mine);
    eq("R15c the white, the golds of the buttons and the green are the calculator's", off.join(" "), "");
    eq("R15c2 …and the rest is the page's own: the ground, the black, its tint for the sheet's edge, the grey, and the two golds of the lines",
      (css.match(/#[0-9A-Fa-f]{3,8}\b/g) ?? []).filter((c) => !SAME.some(([mine]) => ours(mine) === c)).join(" "), "#F1F1EF #11111126 #111111 #5C5C5C #C9A961 #E3D6B4");
    // Owner ruling, 2026-12-23: "this version with just gold buttons".
    check("R15c3 the money is black: the one gold fill on the page is the Sign button, and nothing on it is red",
      !/color:/.test(rule(".lgp .lgp-big") + rule(".lgp .lgp-amount") + rule(".lgp .lgp-q-fig") + rule(".lgp .lgp-sum-fig")) &&
        (css.match(/background:var\(--accent\)/g) ?? []).length === 1 && /background:var\(--accent\)/.test(rule(".lgp .lgp-btn")) &&
        !/A8443B|--critical|\bred\b/i.test(css));
  }
  check("R15d the public page puts the sheet on the ground the document declares",
    new RegExp(`background: "${/--ground:(#[0-9A-Fa-f]{6});/.exec(css)?.[1] ?? "x"}"`).test(pageSrc));
  check("R16 no offer source says AI system",
    !/AI system/i.test(comp + strip(read("src/lib/client-offer.ts")) + pageSrc));

  // Only the offer reads the mode. The calculator, the scan and the CRM deal
  // values keep the standard figures, whatever the offer page is showing.
  const NEW = /OFFER_MODE|FOUNDING_FEE_CAD|PAY_NOW_CAD/;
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
    eq("R20c …and names the founding fee", unset.payLabel, "Pay $1,500 CAD");
    check("R20d …the standard link and the retired link are on no button",
      unset.hrefs.includes(F) && !unset.hrefs.includes(S) && !unset.hrefs.includes(OLD), unset.hrefs.join(" "));
    check("R20e …and the standard prices are nowhere in the page", !unset.standardPriceInHtml && /We fix it for \$1,500 One payment\. No monthly fee\./.test(unset.seen));
    eq("R20f …with nothing for the pre-send check to say", unset.problems.join(" | "), "");

    eq("R21 NEXT_PUBLIC_OFFER_MODE=standard switches the offer", `${standard.mode} ${standard.offerMode}`, "standard standard");
    eq("R21b …its Pay button goes to the standard link", standard.payHref, S);
    eq("R21c …and takes the build only", standard.payLabel, "Pay $6,500 CAD");
    check("R21d …the founding link and the retired link are on no button",
      standard.hrefs.includes(S) && !standard.hrefs.includes(F) && !standard.hrefs.includes(OLD), standard.hrefs.join(" "));
    check("R21e …and the page shows the build and the monthly",
      standard.seen.includes("We fix it for $6,500 One payment, then $1,000 a month once it's switched on.") &&
        !/No monthly fee|every dollar back/.test(standard.seen));

    eq("R22 a mode it does not know is the founding offer", `${odd.mode} ${odd.payHref}`, `founding ${F}`);

    // No link for the mode that is on: no Pay button, and the operator is told
    // which variable. The other mode's link is never borrowed.
    eq("R23 founding with no founding link: no payment on the offer", noFounding.payHref, null);
    check("R23b …no Pay button, and no borrowed link",
      !/Pay \$/.test(noFounding.seen) && !noFounding.hrefs.includes(S) && !noFounding.hrefs.includes(OLD), noFounding.hrefs.join(" "));
    check("R23c …and the pre-send check names the founding variable",
      noFounding.problems.includes(paymentUnset("founding")) && paymentUnset("founding").includes(PAYMENT_URL_ENV_VARS.founding) &&
        paymentUnset("founding").includes("“Pay $1,500 CAD”"), noFounding.problems.join(" | "));
    eq("R24 standard with no standard link: no payment on the offer", noStandard.payHref, null);
    check("R24b …no Pay button, and no borrowed link",
      !/Pay \$/.test(noStandard.seen) && !noStandard.hrefs.includes(F) && !noStandard.hrefs.includes(OLD), noStandard.hrefs.join(" "));
    check("R24c …and the pre-send check names the standard variable",
      noStandard.problems.includes(paymentUnset("standard")) && paymentUnset("standard").includes(PAYMENT_URL_ENV_VARS.standard) &&
        paymentUnset("standard").includes("“Pay $6,500 CAD”"), noStandard.problems.join(" | "));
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

// ── T · Copy link, Download, and "See your answers" ─────────────────────────
// Owner ruling, 2026-12-23: "downloadable. link copyable." and "somewhere from
// this section allow them to see a picture of the calculator… just a small
// button to expand to another page".
{
  const both = (mode: OfferMode, worst = true): Built => ({
    ...offerFor(worst, {}, mode)!,
    agreement: { label: "Sign the agreement", href: "https://sign.example/x" },
    payment: { label: `Pay $${PAY_NOW_CAD[mode].toLocaleString("en-CA")} CAD`, href: "https://pay.example/x" },
  });
  const plain = render(both("founding"));

  // COPY LINK AND DOWNLOAD sit over the sheet, on the public page only. They are
  // the viewer's, not the document's: the offer's own words do not change.
  const withTools = renderToStaticMarkup(
    createElement(ClientOffer, { offer: both("founding"), tools: createElement("span", null, "TOOLS") })
  );
  check("T1 the tools render in a bar over the sheet", /<div class="lgp-bar"><span>TOOLS<\/span><\/div><div class="lgp-doc">/.test(withTools));
  eq("T1b …and the document under them says exactly what it said", seen(withTools).trim(), `TOOLS ${seen(plain).trim()}`);
  check("T1c without tools there is no bar", !/class="lgp-bar"/.test(plain));
  const toolsRaw = read("src/components/client/OfferTools.tsx");
  const tools = strip(toolsRaw);
  check("T2 the two tools are Copy link and Download",
    toolsRaw.startsWith('"use client";') && /"Link copied" : "Copy link"/.test(tools) &&
      /navigator\.clipboard\.writeText\(url\)/.test(tools) && /<a className="lgp-tool" href=\{pdfHref\} download>\s*Download\s*<\/a>/.test(tools));
  check("T2b the link copied is the page's own address, with nothing tacked on",
    /window\.location\.origin \+ window\.location\.pathname/.test(tools));
  const publicPage = strip(read("src/app/p/[publicId]/page.tsx"));
  check("T3 the public page hands them in, with the PDF beside the page",
    /tools=\{<OfferTools pdfHref=\{`\/p\/\$\{params\.publicId\}\/pdf`\} \/>\}/.test(publicPage));
  check("T3b the call screen presents the document alone: no tools, no button",
    /<ClientOffer offer=\{offer\} \/>/.test(strip(read("src/components/call/ZoomRunner.tsx"))));

  // "SEE YOUR ANSWERS": one small button under the estimate's small print
  // (owner, 2026-12-23: "keep the calculator preview button add it to where it
  // fits").
  const withAnswers = renderToStaticMarkup(createElement(ClientOffer, { offer: both("founding"), answersHref: "/p/abc/calculator" }));
  eq("T4 the button adds three words to the loss block and nothing else",
    seen(withAnswers).trim(),
    seen(plain).trim().replace("Our estimate, from the numbers you gave us.", "Our estimate, from the numbers you gave us. See your answers"));
  eq("T4b …as one link, to the address it was given",
    Array.from(withAnswers.matchAll(/<a class="lgp-more" href="([^"]*)">([^<]*)<\/a>/g)).map((m) => `${m[2]} ${m[1]}`).join(" | "),
    "See your answers /p/abc/calculator");
  check("T4c …right under the small print, inside the loss block",
    /<p class="lgp-fine">Our estimate, from the numbers you gave us\.<\/p><a class="lgp-more" href="\/p\/abc\/calculator">See your answers<\/a><\/section>/.test(withAnswers));
  check("T4d no loss block, no button",
    !/lgp-more/.test(markup(renderToStaticMarkup(createElement(ClientOffer, { offer: both("founding", false), answersHref: "/p/abc/calculator" })))));
  check("T4e the public page points it at the calculator beside the offer",
    /answersHref=\{`\/p\/\$\{params\.publicId\}\/calculator`\}/.test(publicPage));

  // THE DOWNLOAD. One Letter page that says what the page says.
  // Every run of text in the file is one TJ: its letters in pieces, with the
  // space the face takes out between two of them written as a number between
  // the pieces. Read back, the pieces of a run are one string.
  const pdfRuns = (pdf: Buffer): string[] =>
    Array.from(pdf.toString("latin1").matchAll(/\[(<[0-9a-f]*>(?: -?\d+ <[0-9a-f]*>)*)\] TJ/g)).map((m) =>
      Array.from(m[1].matchAll(/<([0-9a-f]*)>/g)).map((p) => Buffer.from(p[1], "hex").toString("latin1")).join(""));
  const pdfText = (pdf: Buffer): string => pdfRuns(pdf).join(" ").replace(/\s+/g, " ").trim();
  const pdfLinks = (pdf: Buffer): string[] =>
    Array.from(pdf.toString("latin1").matchAll(/\/URI <([0-9a-f]*)>/g)).map((m) => Buffer.from(m[1], "hex").toString("latin1"));
  for (const mode of ["founding", "standard"] as const) {
    const o = both(mode);
    const pdf = offerPdf(o);
    const raw = pdf.toString("latin1");
    check(`T5 ${mode}: the download is a one-page PDF`,
      raw.startsWith("%PDF-1.4\n") && raw.endsWith("%%EOF\n") && /\/Type \/Pages \/Kids \[3 0 R\] \/Count 1/.test(raw) &&
        /\/MediaBox \[0 0 612 792\]/.test(raw));
    // Every entry in the cross-reference table points at the object it names.
    const table = /xref\n0 (\d+)\n0000000000 65535 f \n((?:\d{10} 00000 n \n)+)trailer/.exec(raw);
    const offsets = (table?.[2].match(/\d{10}/g) ?? []).map(Number);
    check(`T5b ${mode}: its cross-reference table is true`,
      offsets.length > 0 && offsets.length + 1 === Number(table?.[1]) && offsets.every((at, i) => raw.startsWith(`${i + 1} 0 obj\n`, at)) &&
        Number(/startxref\n(\d+)\n/.exec(raw)?.[1]) === raw.lastIndexOf("xref\n0 "));
    // Word for word, but for the signature: on the page it is the name in the
    // handwriting face, in the file it is a picture of the same.
    // Capitals aside: on the page the two labels and our name are capitals by
    // their styling, in the file they are written as capitals.
    eq(`T5c ${mode}: it says what the page says, word for word`,
      pdfText(pdf).replace("Kevin Ghai , Founder", "Kevin Ghai, Founder").toLowerCase(),
      seen(render(o)).trim().replace("Kevin Ghai Kevin Ghai, Founder", "Kevin Ghai, Founder").toLowerCase());
    // The lines in Cinzel are written the way the page writes them: the face
    // has no lower case, so it draws them as capitals itself, and a reader who
    // copies a line out of the file gets the page's own words.
    check(`T5c2 ${mode}: our name and the two labels are written as capitals; every other line as the page writes it`,
      pdfText(pdf).startsWith("RECLAIMEDHQ Welcome. RIGHT NOW, YOU'RE LOSING ABOUT $") &&
        pdfText(pdf).includes(" a month Our estimate, from the numbers you gave us. WE FIX IT FOR $") &&
        pdfText(pdf).includes(" You run your business. We take care of the rest. We build it for you Set up and tested") &&
        pdfText(pdf).includes(" It will be a pleasure looking after you. If you need anything, call or text me directly. Kevin Ghai"),
      pdfText(pdf).slice(0, 160));
    eq(`T5d ${mode}: its links are the page's: the agreement, the payment, then the number that dials`,
      pdfLinks(pdf).join(" | "), "https://sign.example/x | https://pay.example/x | tel:+19054837430");
    // Owner ruling, 2026-12-23, on a download set in the faces a reader has of
    // its own: "should look the same as the link". The file carries the page's
    // two typefaces, and names no other.
    const FACE_NAMES = ["Inter-Medium", "Inter-SemiBold", "Inter-Bold", "Cinzel-SemiBold", "Cinzel-Bold"];
    check(`T5e ${mode}: the page's two typefaces are inside the file, and it names no other; the logo and the signature are drawn`,
      FACE_NAMES.every((name, i) =>
        new RegExp(`<< /Type /Font /Subtype /TrueType /BaseFont /RHQSUB\\+${name} /FirstChar 32 /LastChar 255 /Widths \\[[\\d ]+\\] /FontDescriptor \\d+ 0 R /Encoding /WinAnsiEncoding >>`).test(raw) &&
          new RegExp(`/FontName /RHQSUB\\+${name} /Flags 32 [^>]*/FontFile2 \\d+ 0 R >>`).test(raw) &&
          new RegExp(`/F${i + 1} \\d+ 0 R`).test(raw)) &&
        (raw.match(/\/BaseFont \//g) ?? []).length === 5 && !/\/Type1|Helvetica|Times|Courier|Arial/.test(raw) &&
        /\/Im1 Do/.test(raw) && /\/Im2 Do/.test(raw) && (raw.match(/\/SMask \d+ 0 R/g) ?? []).length === 2);
    {
      // Each font file, taken back out of the PDF: it opens, it is as long as
      // the file says, and it is a TrueType font with its outlines in it.
      const files = Array.from(raw.matchAll(/<< \/Length1 (\d+) \/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/g)).map((m) => {
        const start = (m.index ?? 0) + m[0].length;
        try {
          const font = inflateSync(pdf.subarray(start, start + Number(m[2])));
          const tags = Array.from({ length: font.readUInt16BE(4) }, (_, i) => font.toString("latin1", 12 + 16 * i, 16 + 16 * i));
          return font.length === Number(m[1]) && font.readUInt32BE(0) === 0x00010000 &&
            ["cmap", "glyf", "head", "hhea", "hmtx", "loca", "maxp"].every((tag) => tags.includes(tag));
        } catch {
          return false;
        }
      });
      check(`T5e2 ${mode}: all five font files open, at the length the file states`, files.length === 5 && files.every(Boolean), JSON.stringify(files));
      // Every run names one of the five, and every letter written is one that
      // face can draw: nothing falls back to a reader's own font or to a blank.
      const runs = Array.from(raw.matchAll(/BT \/F(\d) [\d.]+ Tf [^\[\n]*\[(<[0-9a-f]*>(?: -?\d+ <[0-9a-f]*>)*)\] TJ/g));
      const faces = [OFFER_FONTS.text, OFFER_FONTS.semi, OFFER_FONTS.bold, OFFER_FONTS.crest, OFFER_FONTS.crestBold];
      const blank = runs.filter((m) =>
        !faces[Number(m[1]) - 1] ||
        Array.from(Buffer.from(Array.from(m[2].matchAll(/<([0-9a-f]*)>/g)).map((p) => p[1]).join(""), "hex")).some((b) => !(faces[Number(m[1]) - 1].widths[b - 32] > 0)));
      check(`T5e3 ${mode}: every run is in one of the five, and every letter in it is one the face has`,
        runs.length === pdfRuns(pdf).length && runs.length > 20 && blank.length === 0, `${runs.length} runs, ${blank.length} with a letter missing`);
      // A PDF reader does not kern. The space Cinzel takes out between the "W"
      // and the "e" of the welcome is in the line, as the browser sets it.
      check(`T5e4 ${mode}: the pairs are closed up the way the page closes them`,
        /BT \/F4 [\d.]+ Tf [^\[\n]*\[<57> [1-9]\d* <65/.test(raw) && (raw.match(/> -?\d+ </g) ?? []).length > 40);
    }
    {
      const baselines = Array.from(raw.matchAll(/ (-?[\d.]+) Td /g)).map((m) => Number(m[1]));
      check(`T5f ${mode}: nothing runs off the sheet`,
        baselines.length > 20 && Math.min(...baselines) >= 36 && Math.max(...baselines) <= 756, `${Math.min(...baselines)} to ${Math.max(...baselines)}`);
    }
    // Owner ruling, 2026-12-23: "just black to white". The band is filled, the
    // seal is drawn on its edge, and nothing is drawn between the two.
    check(`T5g ${mode}: the band runs straight into the white, with the seal on its edge`,
      /^0\.07 0\.07 0\.07 rg 0 752 612 40 re f\n1 1 1 rg 0\.79 0\.66 0\.38 RG 0\.75 w [^\n]* c h B\n/m.test(raw));
  }
  {
    const founding = offerPdf(both("founding"), { answersUrl: "https://offer.example/p/abc/calculator" });
    eq("T6 with a full address the PDF carries the small button too, as its first link",
      pdfLinks(founding).join(" | "), "https://offer.example/p/abc/calculator | https://sign.example/x | https://pay.example/x | tel:+19054837430");
    check("T6b …in the same place",
      pdfText(founding).includes("Our estimate, from the numbers you gave us. See your answers WE FIX IT FOR"));
    const bare = offerPdf({ ...both("founding"), agreement: undefined, payment: undefined });
    check("T6c with neither link set the PDF has no button, and the only link is the number",
      pdfLinks(bare).join(" | ") === "tel:+19054837430" && !/Sign the agreement|Pay \$/.test(pdfText(bare)));
    // The standard prices are nowhere in a founding download either.
    const clean = pdfText(offerPdf(both("founding", false)));
    check("T6d founding: no standard price in the download", !/6,?500|1,?000/.test(clean) && !/losing about/.test(clean), clean);
    const pdfSrc = strip(read("src/lib/offer-pdf.ts"));
    const std = /if \(offer\.mode === "standard"\) \{[\s\S]*?\n  \}/.exec(pdfSrc)?.[0] ?? "";
    check("T6e …because the standard prices are read only inside its standard block",
      /setupFeeCad/.test(std) && /monthlyRetainerCad/.test(std) && !/setupFeeCad|monthlyRetainerCad/.test(pdfSrc.replace(std, "")));
    const name = offerPdfFilename('Crangle/Roofing: "Ltd"\n');
    check("T6f the file is named for the business, safely",
      name.full === "Crangle Roofing Ltd - ReclaimedHQ.pdf" && name.ascii === name.full, JSON.stringify(name));
    check("T6g …and a name outside ASCII keeps a plain fallback",
      offerPdfFilename("Café Zoë").ascii === "Cafe Zoe - ReclaimedHQ.pdf" && offerPdfFilename("Café Zoë").full === "Café Zoë - ReclaimedHQ.pdf");
  }
  const route = strip(read("src/app/p/[publicId]/pdf/route.ts"));
  check("T7 the download serves what the page serves, and goes when the page goes",
    /if \(!row \|\| row\.business\.deletedAt\) return notFound\(\);/.test(route) && /if \(!offer\) return notFound\(\);/.test(route) &&
      /buildClientOffer\(/.test(route) && /offerPdf\(offer, \{ answersUrl: `\$\{page\}\/calculator` \}\)/.test(route));
  check("T7b …as a file, never cached, with no price in its name",
    /"Content-Type": "application\/pdf"/.test(route) && /attachment; filename=/.test(route) &&
      /"Cache-Control": "private, no-store"/.test(route) && !/_CAD\b|\$\d/.test(route));
}

// ── U · The second document: the saved calculator, read only ────────────────
// What "See your answers" opens: the two numbers, each question with what they
// answered, what each is costing a month, and the total. A picture of the
// calculator, for the partner who was not on the call.
{
  const inputs = emptyInputs();
  inputs.monthlyEnquiries = 45;
  inputs.avgJobValue = 850;
  // The first covered, the second never asked, the rest at their worst.
  LEAKS.forEach((leak, i) => (inputs.answers[leak.id] = i === 0 ? 0 : i === 1 ? null : leak.options.length - 1));
  inputs.customRows[0] = { label: "Abandoned online bookings", jobsPerMonth: 1 };
  const computed = computeAssessment(inputs);
  const src = { business: { name: PROSPECT.name, city: PROSPECT.city }, monthlyEnquiries: 45, avgJobValue: 850, computed };
  const sheet = buildCalculatorSheet(src)!;
  const offer = buildClientOffer({ business: PROSPECT, computed, workflowToggles: {} })!;
  const n = (v: number) => `$${v.toLocaleString("en-CA")}`;

  check("U1 a saved calculator builds a sheet", sheet !== null && sheet.priced);
  eq("U2 every question is on it, in the calculator's order",
    sheet.questions.map((q) => q.prompt).join(" | "), LEAKS.map((l) => l.prompt).join(" | "));
  eq("U3 each answer is the one they picked, in their words",
    sheet.questions.map((q) => q.answer ?? "(none)").join(" | "),
    LEAKS.map((l, i) => (i === 1 ? "(none)" : l.options[i === 0 ? 0 : l.options.length - 1].text)).join(" | "));
  check("U4 a covered area is covered, not a zero; a question never asked has no figure",
    sheet.questions[0].covered && sheet.questions[0].low === null && !sheet.questions[1].covered && sheet.questions[1].low === null);
  const sum = (pick: "low" | "high") =>
    sheet.questions.reduce((t, q) => t + (q[pick] ?? 0), 0) + sheet.others.reduce((t, o) => t + o[pick], 0);
  check("U5 the figures on it add up to the total on the offer",
    sheet.totalHigh > 0 && sum("low") === sheet.totalLow && sum("high") === sheet.totalHigh &&
      sheet.totalLow === offer.totalLow && sheet.totalHigh === offer.totalHigh,
    `${sum("low")} to ${sum("high")} against ${offer.totalLow} to ${offer.totalHigh}`);
  check("U5b what they raised themselves is on it with its figure",
    sheet.others.length === 1 && sheet.others[0].label === "Abandoned online bookings" && sheet.others[0].high > 0);

  const html = renderToStaticMarkup(createElement(ClientCalculator, { sheet }));
  const text = seen(html).trim();
  check("U6 it opens with the logo, the calculator's own title, the business and their two numbers",
    text.startsWith(
      `ReclaimedHQ Where the leads are going ${[sheet.business.name, sheet.business.city].filter(Boolean).join(" · ")} ` +
        "Enquiries a month (calls, forms and DMs) 45 Average job value $850 "
    ), text.slice(0, 170));
  check("U7 every question is there word for word, with the answer under it",
    sheet.questions.every((q, i) => text.includes(`${i + 1}. ${q.label} ${q.prompt} ${q.answer ?? "Not answered"}`)),
    sheet.questions.map((q, i) => `${i + 1}:${text.includes(`${i + 1}. ${q.label} ${q.prompt} ${q.answer ?? "Not answered"}`)}`).join(" "));
  check("U8 covered reads Covered, and the totals close the sheet",
    /class="lgp-q-fig is-good">Covered</.test(html) &&
      text.endsWith(`Leaking per month ${n(sheet.totalLow)} to ${n(sheet.totalHigh)} Leaking per year About ${n(sheet.annualLow)} to ${n(sheet.annualHigh)}`),
    text.slice(-150));
  // A picture of the calculator: nothing to change, and nothing about what gets
  // installed. That is the one page they are emailed once they have paid.
  check("U9 nothing on it can be changed", !/<input|<button|<select|<textarea|<form/.test(html));
  check("U10 no workflow is named on it, and no fix",
    WORKFLOWS.every((w) => !text.includes(w.name)) && computed.rows.every((r) => !r.fix || !text.includes(r.fix)));
  check("U11 never says AI system", !/AI system/i.test(html));
  check("U11b it is printed on the offer's own sheet",
    /<div class="lgp-doc"><header class="lgp-banner"><div class="lgp-band" aria-hidden="true"><\/div><div class="lgp-seal" aria-hidden="true"><i><\/i><\/div><p class="lgp-brand">ReclaimedHQ<\/p><h1 class="lgp-welcome">Where the leads are going<\/h1><\/header><div class="lgp-answers">/.test(html));
  {
    const blank = emptyInputs();
    for (const q of LEAKS) blank.answers[q.id] = q.options.length - 1;
    const unpriced = buildCalculatorSheet({ ...src, monthlyEnquiries: null, avgJobValue: null, computed: computeAssessment(blank) })!;
    const t = seen(renderToStaticMarkup(createElement(ClientCalculator, { sheet: unpriced })));
    check("U12 without their two numbers there is no figure anywhere on it, and no total",
      !unpriced.priced && !/\$\s?\d/.test(t) && !/Leaking per/.test(t) && (t.match(/Not given/g) ?? []).length === 2, t.slice(0, 220));
    check("U12b …and it still shows what they answered", unpriced.questions.every((q) => q.answer !== null && t.includes(q.answer)));
  }
  check("U13 a stored value that cannot be read builds no sheet",
    buildCalculatorSheet({ ...src, computed: { rows: "x" } }) === null && buildCalculatorSheet({ ...src, computed: null }) === null);

  const calcPage = strip(read("src/app/p/[publicId]/calculator/page.tsx"));
  check("U14 the page goes when the offer goes, and shows nothing it cannot read",
    /if \(!row \|\| row\.business\.deletedAt\) notFound\(\);/.test(calcPage) && /if \(!sheet\) notFound\(\);/.test(calcPage));
  check("U14b it reads only what the sheet needs: no notes, no toggles",
    /select: \{\s*monthlyEnquiries: true,\s*avgJobValue: true,\s*computed: true,\s*business: \{ select: \{ name: true, city: true, address: true, deletedAt: true \} \},\s*\}/.test(calcPage));
  check("U14c one way back, to the offer",
    /<a className="lgp-tool is-back" href=\{`\/p\/\$\{params\.publicId\}`\}>\s*Back to the offer\s*<\/a>/.test(calcPage));
  check("U14d no figure in its link preview",
    /generateMetadata/.test(calcPage) &&
      !/\$\d|_CAD\b|total/i.test(calcPage.slice(calcPage.indexOf("export async function generateMetadata"), calcPage.indexOf("export default"))));
}

// ── V · The owner's name is typed beside the offer link ─────────────────────
// Owner, 2026-12-23: "If I can't already edit that name where I copy the offer
// link, add one small field for it there."
{
  const kitRaw = read("src/components/businesses/ClientKit.tsx");
  const kit = strip(kitRaw);
  const offerRow = kit.slice(kit.indexOf('title="Offer page"'), kit.indexOf('title="Full scope one-pager"'));
  check("V1 the field sits in the Offer page row, beside Copy link",
    /<OwnerName businessId=\{businessId\} ownerName=\{ownerName\} onSaved=\{onOwnerName\} \/>/.test(offerRow) && /<CopyLink url=\{offerShareUrl\(offerPublicId\)\}/.test(offerRow));
  check("V1b it is one small field, saved when left or on Enter, to the business itself",
    (kit.match(/<input\b/g) ?? []).length === 1 && /onBlur=\{save\}/.test(kit) &&
      /fetch\(`\/api\/businesses\/\$\{businessId\}`, \{\s*method: "PATCH"/.test(kit) && /body: JSON\.stringify\(\{ ownerName: next \}\)/.test(kit));
  check("V1c the row says what the page will open with, by the page's own rule",
    /firstNameOf\(ownerName\)/.test(kit) && /Opens with “Welcome, \$\{first\}\.”/.test(kitRaw));
  // What the save accepts: trimmed, blank is no name, and an absent key leaves
  // the stored name alone.
  const parsed = (v: unknown) => {
    const r = updateBusinessSchema.safeParse(v);
    return r.success ? JSON.stringify(r.data) : "refused";
  };
  eq("V2 a typed name is saved trimmed", parsed({ ownerName: "  Dana Whitlock " }), '{"ownerName":"Dana Whitlock"}');
  eq("V2b a blank clears it", `${parsed({ ownerName: "   " })} ${parsed({ ownerName: "" })} ${parsed({ ownerName: null })}`,
    '{"ownerName":null} {"ownerName":null} {"ownerName":null}');
  eq("V2c an update that does not mention it leaves it alone", parsed({ notes: "x" }), '{"notes":"x"}');
  eq("V2d a name too long to be one is refused", parsed({ ownerName: "x".repeat(121) }), "refused");
  const feed = strip(read("src/app/api/assets/library/route.ts"));
  check("V3 the Library reads the name and hands it to the row",
    /ownerName: true,/.test(feed) && /ownerName: b\.ownerName,/.test(feed) &&
      /ownerName=\{item\.business\.ownerName \?\? null\}/.test(strip(read("src/app/(dashboard)/library/page.tsx"))));
  // Never guessed, and never written over: the lead scan only fills a name
  // that is missing.
  check("V4 nothing writes over a name that is already there",
    /if \(biz\.ownerName\) \{\s*return NextResponse\.json\(\{ ownerName: biz\.ownerName \}\);/.test(strip(read("src/app/api/opportunities/owner/route.ts"))) &&
      /leads\.filter\(\(l\) => l\.website && !l\.ownerName\)/.test(strip(read("src/app/api/opportunities/triage/route.ts"))));
}

// ── Report ─────────────────────────────────────────────────────────────
if (failures.length > 0) {
  console.error(`\n✗ verify-offer-page: ${failures.length} FAILED, ${pass} passed\n`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  console.error("");
  process.exit(1);
}
console.log(`✓ verify-offer-page: ${pass} assertions passed`);
console.log(`  build: ${ALWAYS_INSTALLED_COUNT} always installed + ${DECIDABLE_WORKFLOWS.length} decisions = ${WORKFLOWS.length}`);
console.log(`  share base: ${PUBLIC_BASE_URL ?? "(unset — copy refuses, by design)"}`);
