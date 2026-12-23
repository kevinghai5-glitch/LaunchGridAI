// WHO GETS CALLED, AND IN WHAT ORDER — established businesses first.
//
//   node_modules/.bin/tsx scripts/verify-prospect-ranking.ts
//   npm run verify:ranking
//
// The rule (src/lib/crm.ts): under MIN_REVIEWS Google reviews — 0 or a missing
// count included — a business is not a cold-call prospect anywhere. Nothing
// else disqualifies. Everyone over the floor is ranked most reviews first, then
// higher rating, and every lead is tagged with its review band.
//
// It replaced a score that ranked by how WEAK a business looked, so the
// smallest operators topped every list. The regression to guard against is that
// score, or its labels, creeping back in through any one surface.
//
//   1  the floor
//   2  the bands
//   3  the ordering
//   4  the gap labels
//   5  the GoHighLevel CSV
//   6  the SDR pick, and the supply counts beside it
//   7  the generator's collection loop (source scan — reaching it runs Places)
//   8  the call queue: today's order on the real comparator; the floor in the
//      selection, the export and the calendar count (source scan — they read the DB)
//   9  the two opportunities routes
//   10 no trace of the old score
//
// Every assertion feeds one counter and the process exits non-zero on it.

import { readFileSync, readdirSync, statSync } from "fs";
import { join, relative } from "path";
import {
  MIN_REVIEWS,
  compareProspects,
  gapsFor,
  isCallableProspect,
  reviewBand,
} from "../src/lib/crm";
import { CSV_HEADERS, buildCallQueueCsv, type ExportLead } from "../src/lib/call-queue-csv";
import { pickForAssignment, type PoolPick, type SdrAssignment } from "../src/lib/sdr-batches";
import { REGIONS } from "../src/lib/call-timing";
import { isInQueue } from "../src/lib/call-queue";
// Constructs the Prisma client but never queries it (as verify-export does).
import { compareTodayLeads } from "../src/lib/call-queue-query";

let pass = 0;
const failures: string[] = [];
const check = (name: string, cond: boolean, detail = "") => {
  if (cond) pass++;
  else failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
};
const eq = (name: string, a: unknown, b: unknown) =>
  check(name, JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const ROOT = join(__dirname, "..");
const read = (p: string): string => readFileSync(join(ROOT, p), "utf8");
// Comments explaining a removed thing name that thing; a scan for its absence
// must not read them as evidence. The `:` guard keeps "https://" intact.
const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

// ── 1 · The floor ────────────────────────────────────────────────────────────
{
  eq("1a the floor is 5 reviews", MIN_REVIEWS, 5);
  check("1b null is excluded", !isCallableProspect(null));
  check("1c undefined (missing count) is excluded", !isCallableProspect(undefined));
  check("1d NaN is excluded", !isCallableProspect(NaN));
  check("1e 0 is excluded", !isCallableProspect(0));
  check("1f 4 is excluded", !isCallableProspect(4));
  check("1g 5 is in", isCallableProspect(5));
  check("1h a big count is in", isCallableProspect(10000));
  check("1i Infinity is not a real count", !isCallableProspect(Infinity));
}

// ── 2 · The bands ────────────────────────────────────────────────────────────
{
  const cases: [number | null | undefined, string | null][] = [
    [null, null], [undefined, null], [NaN, null], [0, null], [4, null],
    [5, "5-24"], [24, "5-24"],
    [25, "25-74"], [74, "25-74"],
    [75, "75+"], [10000, "75+"],
  ];
  for (const [n, want] of cases) eq(`2 reviewBand(${n}) → ${want}`, reviewBand(n), want);
  check("2b a band exists exactly when the lead is callable",
    [null, undefined, NaN, 0, 4, 5, 24, 25, 74, 75, 10000].every((n) => (reviewBand(n) !== null) === isCallableProspect(n)));
}

// ── 3 · The ordering ─────────────────────────────────────────────────────────
{
  const rows = [
    { id: "small-5star", reviews: 10, rating: 5 },
    { id: "big-low", reviews: 200, rating: 3.1 },
    { id: "big-high", reviews: 200, rating: 4.9 },
    { id: "missing-count", reviews: null, rating: 5 },
    { id: "missing-rating", reviews: 5, rating: null },
  ];
  eq("3a most reviews first, higher rating breaks the tie, missing counts last",
    [...rows].sort(compareProspects).map((r) => r.id),
    ["big-high", "big-low", "small-5star", "missing-rating", "missing-count"]);
  check("3b more reviews wins even against a better rating", compareProspects({ reviews: 300, rating: 3 }, { reviews: 299, rating: 5 }) < 0);
  check("3c the same review count: higher rating first", compareProspects({ reviews: 50, rating: 4.9 }, { reviews: 50, rating: 4.1 }) < 0);
  eq("3d a full tie is 0, so callers add their own tiebreak", compareProspects({ reviews: 50, rating: 4.5 }, { reviews: 50, rating: 4.5 }), 0);
  check("3e a missing count reads as 0", compareProspects({ reviews: null, rating: 5 }, { reviews: 1, rating: 1 }) > 0);
  eq("3f a NaN rating reads as 0", compareProspects({ reviews: 9, rating: NaN }, { reviews: 9, rating: 0 }), 0);
  eq("3g undefined reads as 0", compareProspects({ reviews: undefined, rating: undefined }, { reviews: 0, rating: 0 }), 0);
  check("3h antisymmetric", Math.sign(compareProspects(rows[0], rows[1])) === -Math.sign(compareProspects(rows[1], rows[0])));
}

// ── 4 · The gap labels ───────────────────────────────────────────────────────
{
  const REMOVED = [/no reviews yet/i, /thin review/i, /modest review/i, /upsell/i, /strong presence/i, /review volume/i];
  const seen = new Set<string>();
  for (const rating of [0, 1, 3.5, 4.1, 4.19, 4.2, 4.9, 5]) {
    for (const site of [true, false]) for (const g of gapsFor(rating, site)) seen.add(g);
  }
  const bad = Array.from(seen).filter((g) => REMOVED.some((re) => re.test(g)));
  check("4a no removed label comes back, for any input", bad.length === 0, bad.join(" | "));
  const unknown = Array.from(seen).filter((g) => g !== "No website detected" && !/^\d\.\d★ reputation gap$/.test(g));
  check("4b only the two kept labels exist", unknown.length === 0, unknown.join(" | "));
  eq("4c the reviews parameter is gone", gapsFor.length, 2);
  eq("4d an established business with a site and a good rating has NO gaps", gapsFor(4.8, true), []);
  eq("4e no website and a weak rating are both still named", gapsFor(3.5, false), ["No website detected", "3.5★ reputation gap"]);
  eq("4f an unknown rating (0) is not a reputation gap", gapsFor(0, true), []);

  // An empty list must render NOTHING: no empty "Likely funnel gaps" block, no
  // fallback text. Every gaps block in the UI sits behind gaps.length > 0.
  for (const [file, marker, n] of [
    ["src/app/(dashboard)/businesses/page.tsx", "Likely funnel gaps", 2],
    ["src/app/(dashboard)/businesses/page.tsx", "Gaps · ", 1],
    ["src/app/(dashboard)/crm/page.tsx", "Likely funnel gaps", 1],
  ] as const) {
    const src = read(file);
    const at: number[] = [];
    for (let i = src.indexOf(marker); i !== -1; i = src.indexOf(marker, i + 1)) at.push(i);
    eq(`4g ${file}: ${n} "${marker}" block(s)`, at.length, n);
    check(`4h ${file}: every "${marker}" block is behind gaps.length > 0`,
      at.length > 0 && at.every((i) => src.slice(Math.max(0, i - 220), i).includes("{gaps.length > 0 && (")));
  }
  const dash = read("src/app/(dashboard)/dashboard/DashboardBody.tsx");
  check("4i the dashboard drops the separator when there is no gap", /\{o\.weakness \? ` · \$\{o\.weakness\}` : ""\}/.test(dash));
}

// ── 5 · The GoHighLevel CSV ──────────────────────────────────────────────────
{
  // The twelve headers GHL's saved mapping already knows, in order. Review Band
  // is APPENDED so none of them moves.
  const PREVIOUS = [
    "First Name", "Last Name", "Business Name", "Phone", "Address", "City",
    "Website", "Industry", "Rating", "Reviews", "Call Angle", "Tags",
  ];
  eq("5a the headers are the previous twelve, unchanged and in order, plus Review Band last", CSV_HEADERS, [...PREVIOUS, "Review Band"]);

  const lead = (id: string, reviewCount: number | null): ExportLead => ({
    id, name: "Summit Roofing", phone: "(416) 555-0123", website: null, city: "Toronto",
    address: "12 King St W, Toronto, ON", industry: "Roofing", status: "QUEUED", dialStatus: "fresh",
    nextAction: "Cold call", attemptCount: 0, rating: 4.6, reviewCount, mapsUrl: null,
    painPoint: null, outreachAngle: "Plain, no commas", ownerName: "Dana Whitfield",
  });
  const counts = [5, 24, 25, 74, 75, 10000, 4, 0, null];
  const csv = buildCallQueueCsv(counts.map((c, i) => lead(`l${i}`, c)), "2026-09-28").csv;
  // The band never holds a comma or a quote, so the last cell is everything
  // after the last comma.
  const bands = csv.split("\r\n").filter(Boolean).slice(1).map((l) => l.slice(l.lastIndexOf(",") + 1));
  eq("5b each row carries its band (blank under the floor)", bands, ["5-24", "5-24", "25-74", "25-74", "75+", "75+", "", "", ""]);

  // Every CSV that reaches GoHighLevel goes through buildCallQueueCsv, so every
  // one carries the column. Pinned so a second builder cannot appear unseen.
  const srcFiles: string[] = [];
  const walk = (dir: string) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(f)) srcFiles.push(p);
    }
  };
  walk(join(ROOT, "src"));
  const rel = (p: string) => relative(ROOT, p);
  const builders = srcFiles.filter((p) => readFileSync(p, "utf8").includes("buildCallQueueCsv(")).map(rel).sort();
  eq("5c the GHL CSVs: the call-queue export and the SDR batch files, both via buildCallQueueCsv", builders,
    ["src/app/api/call-queue/export/route.ts", "src/app/api/sdr/batches/route.ts", "src/lib/call-queue-csv.ts"]);
  const csvish = srcFiles.filter((p) => /text\/csv|\.csv\b/.test(readFileSync(p, "utf8"))).map(rel).sort();
  // The Lead generator's three files are NOT GHL imports of the queue: they
  // are built in their own module (lead-csv.ts, pinned by verify-lead-generator)
  // and carry the same Review Band column from the same reviewBand().
  eq("5d no other file produces a CSV", csvish, [
    "src/app/(dashboard)/call-queue/page.tsx", // downloads the export route's file
    "src/app/api/broker/csv/route.ts", // the Broker list, not a GHL import: built by csvRows in broker.ts (pinned by verify-broker)
    "src/app/api/call-queue/export/route.ts",
    "src/app/api/leads/runs/[id]/csv/route.ts", // serves a lead run's stored file
    "src/app/api/sdr/batches/route.ts",
    "src/lib/call-queue-csv.ts",
    "src/lib/lead-csv.ts", // the Lead generator's builders
    "src/lib/lead-io.ts", // stores a finished run's file on the run
    "src/lib/sdr-batches.ts", // filenames only
  ]);

  // The band is DERIVED from the count stored at creation — no column to drift.
  // SdrProspect still DECLARES a reviewBand column: migration 20260929120000
  // (the Outscraper pool kept on archive/outscraper-sdr-pool) is applied to the
  // database, so the schema keeps it to avoid drift. Nothing on main writes it.
  const model = (name: string) => new RegExp(`model ${name} \\{[\\s\\S]*?\\n\\}`).exec(read("prisma/schema.prisma"))?.[0] ?? "";
  check("5e no reviewBand column on Business", model("Business").length > 0 && !/reviewBand/.test(model("Business")));
  check("5e' the SdrProspect column is never written on main", srcFiles.every((p) => !/reviewBand:\s*reviewBand\(/.test(readFileSync(p, "utf8")) || /call-queue\/route\.ts$/.test(p)));
  const upd = /export const updateBusinessSchema = z\.object\(\{[\s\S]*?\n\}\);/.exec(read("src/lib/validations.ts"))?.[0] ?? "";
  check("5f the edit path cannot rewrite the stored review count", upd.length > 0 && !/reviewCount|rating:/.test(upd));
  check("5g the call-queue API carries the band on every lead", /reviewBand: reviewBand\(b\.reviewCount\)/.test(read("src/app/api/call-queue/route.ts")));
}

// ── 6 · The SDR pick ─────────────────────────────────────────────────────────
{
  type Row = PoolPick & { website: string | null };
  const row = (id: string, metro: string, reviewCount: number | null, rating: number | null, website: string | null = "https://x.example"): Row =>
    ({ id, metro, name: id, phone: "(416) 555-0199", rating, reviewCount, website });
  const pool: Row[] = [
    row("ny-5-boundary", "New York, NY", 5, 4.0),
    row("ny-4", "New York, NY", 4, 5.0),
    row("ny-null", "New York, NY", null, 5.0),
    row("ny-nan", "New York, NY", NaN, 5.0),
    row("ny-0", "New York, NY", 0, 0),
    row("ny-300-low-nosite", "New York, NY", 300, 3.1, null),
    row("ny-300-high", "New York, NY", 300, 4.8),
    row("ny-60", "New York, NY", 60, 4.5),
    row("chi-10000", "Chicago, IL", 10000, 4.9),
  ];
  const line: SdrAssignment = { sdr: "T", niche: "Roofing", regions: [...REGIONS], size: 750 };
  eq("6a under 5 is never picked; region, then most reviews, then rating decide the order",
    pickForAssignment(pool, line).map((r) => r.id),
    ["ny-300-high", "ny-300-low-nosite", "ny-60", "ny-5-boundary", "chi-10000"]);

  // The supply the panel prints is what a batch can pick, not every pooled row.
  const poolRoute = stripComments(read("src/app/api/sdr/pool/route.ts"));
  check("6b the pool's available/byRegion count only unclaimed rows at or above the floor",
    /by: \["niche", "metro"\],\s*where: \{ userId: session\.user\.id, assignedTo: null, reviewCount: \{ gte: MIN_REVIEWS \} \}/.test(poolRoute) &&
      /for \(const r of callable\) \{[^}]*bucket\.available \+= n;[\s\S]*?bucket\.byRegion\[region\] \+= n;/.test(poolRoute) &&
      (poolRoute.match(/bucket\.available \+=/g) ?? []).length === 1 &&
      (poolRoute.match(/bucket\.byRegion\[region\] \+=/g) ?? []).length === 1);
  const batchesRoute = stripComments(read("src/app/api/sdr/batches/route.ts"));
  check("6c a batch file's runway counts callable rows; the pick still gets every unclaimed row",
    /const available = unclaimed\.filter\(\(r\) => isCallableProspect\(r\.reviewCount\)\)\.length;/.test(batchesRoute) &&
      /pickForAssignment\(unclaimed, line\)/.test(batchesRoute));
}

// ── 7 · The generator's collection loop ──────────────────────────────────────
{
  const src = read("src/lib/daily-prospects.ts");
  const loop = /wave\.forEach\(\(metro, w\) => \{[\s\S]*?metroPools\.set\(metro, pool\);/.exec(src)?.[0] ?? "";
  check("7a the wave merge loop exists", loop.length > 0);
  const at = (s: string) => loop.indexOf(s);
  const PHONE = "if (!p.phone || !p.phone.trim()) continue;";
  const DEDUP = "if (!p.placeId || seen.has(p.placeId)) continue;";
  const floorRe = /if \(!isCallableProspect\(p\.userRatingsTotal\)\) \{\s*excludedUnderMinReviews\+\+;\s*continue;\s*\}/;
  const floor = loop.search(floorRe);
  check("7b the floor is applied in the loop, counting what it drops", floor !== -1);
  check("7c order: benchmark push → phone skip → dedup → seen.add → floor → collect",
    at("pool.push({ name: p.name, reviews: p.userRatingsTotal });") !== -1 &&
      at("pool.push({ name: p.name, reviews: p.userRatingsTotal });") < at(PHONE) &&
      at(PHONE) < at(DEDUP) && at(DEDUP) < at("seen.add(p.placeId);") &&
      at("seen.add(p.placeId);") < floor && floor < at("collected.push({ place: p, metro });"));
  // Next to the phone skip: nothing but the dedup sits between them.
  const between = stripComments(loop.slice(at(PHONE) + PHONE.length, floor)).replace(/\s+/g, " ").trim();
  eq("7d only the seen-dedup sits between the phone skip and the floor", between, `${DEDUP} seen.add(p.placeId);`);
  eq("7e the exclusion is counted in exactly one place", (src.match(/excludedUnderMinReviews\+\+/g) ?? []).length, 1);
  check("7f under-5 competitors still count toward the metro benchmark",
    /if \(p\.name && p\.userRatingsTotal > 0\) \{\s*pool\.push/.test(loop));
  check("7g the waves keep searching until enough CALLABLE prospects are collected", /collected\.length < target/.test(src));
  check("7h the batch reports the count", /excludedUnderMinReviews,\s*\};\s*\}/.test(src) && /excludedUnderMinReviews: number;/.test(src));
  check("7i ranked most-reviews-first, placeId as the final tiebreak, then cut",
    /\.sort\(\s*\(a, b\) =>\s*compareProspects\(\s*\{ reviews: a\.userRatingsTotal, rating: a\.rating \},\s*\{ reviews: b\.userRatingsTotal, rating: b\.rating \}\s*\) \|\| a\.placeId\.localeCompare\(b\.placeId\)\s*\)\s*\.slice\(0, count\)/.test(src));
  const iface = /export interface ScoredProspect extends PlaceResult \{[\s\S]*?\n\}/.exec(src)?.[0] ?? "";
  check("7j ScoredProspect carries no score", iface.length > 0 && !/\bscore\b/.test(stripComments(iface)));
  const gen = read("src/app/api/opportunities/generate/route.ts");
  eq("7k the generate route surfaces the count on both of its answers",
    (gen.match(/excludedUnderMinReviews: batch\.excludedUnderMinReviews/g) ?? []).length, 2);
}

// ── 8 · The call queue selection ─────────────────────────────────────────────
{
  const src = read("src/lib/call-queue-query.ts");
  const qs = stripComments(src);
  const FLOOR_Q = 'if (q.view !== "past" && !isCallableProspect(b.reviewCount)) return false;';
  const HEAD = "businesses.filter((b) => {";
  const at8 = qs.indexOf(HEAD);
  check("8a today and upcoming drop anything under the floor, before either view's rule — its first statement, nothing returns ahead of it",
    at8 !== -1 && qs.slice(at8 + HEAD.length).trimStart().startsWith(FLOOR_Q));

  // Today's order, on the real comparator, with leads approved one click at a
  // time. Approve stamps nextActionAt = now, so each fresh cold call carries its
  // own approval time; that stamp must not outrank a bigger business.
  const now = new Date(2026, 8, 28, 15, 0);
  const at = (day: number, h: number, m: number) => new Date(2026, 8, day, h, m);
  const L = (id: string, status: string, reviewCount: number | null, rating: number | null, nextActionAt: Date | null, followUpUntil: Date | null = null) =>
    ({ id, status, reviewCount, rating, nextActionAt, followUpUntil });
  const leads = [
    L("q-6-approved-yesterday", "QUEUED", 6, 4.8, at(27, 10, 0)),
    L("q-8-approved-0900", "QUEUED", 8, 4.9, at(28, 9, 0)),
    L("q-900-approved-0901", "QUEUED", 900, 4.2, at(28, 9, 1)),
    L("q-500-4.1-approved-0905", "QUEUED", 500, 4.1, at(28, 9, 5)),
    L("q-500-4.9-approved-0905", "QUEUED", 500, 4.9, at(28, 9, 5)),
    L("q-2000-saved-undated", "QUEUED", 2000, 4.5, null),
    L("q-skipped-to-tomorrow", "QUEUED", 5000, 5, at(29, 9, 0)),
    L("callback-due-1400", "CALLBACK", 30, 4.0, at(28, 14, 0)),
    L("waiting-overdue", "WAITING", 12, 3.9, null, at(27, 12, 0)),
    L("zoom-booked-1430", "BOOKED_ZOOM", 3000, 4.9, at(28, 14, 30)),
  ];
  const inToday = leads.filter((l) => isInQueue(l, now));
  const cmp = (a: (typeof leads)[number], b: (typeof leads)[number]) => compareTodayLeads(a, b, now);
  const WANT = [
    "waiting-overdue", "callback-due-1400",
    "q-2000-saved-undated", "q-900-approved-0901", "q-500-4.9-approved-0905", "q-500-4.1-approved-0905",
    "q-8-approved-0900", "q-6-approved-yesterday",
    "zoom-booked-1430",
  ];
  eq("8b today: due follow-ups and callbacks first, then every cold call most reviews first (rating on a tie) whatever its approval time; a skip still defers",
    [...inToday].sort(cmp).map((l) => l.id), WANT);
  eq("8c the same order from the reversed input", [...inToday].reverse().sort(cmp).map((l) => l.id), WANT);
  check("8d antisymmetric on every pair",
    inToday.every((a) => inToday.every((b) => Math.sign(cmp(a, b)) === -Math.sign(cmp(b, a)))));
  check("8e a full tie falls back to id", cmp(L("a", "QUEUED", 50, 4.5, at(28, 9, 0)), L("b", "QUEUED", 50, 4.5, at(28, 8, 0))) < 0);
  check("8f the today view sorts with that comparator", /: filtered\.sort\(\(a, b\) => compareTodayLeads\(a, b, now\)\);/.test(qs));

  check("8g past is history: still most-recent call first",
    /q\.view === "past"\s*\?\s*filtered\.sort\(\s*\(a, b\) =>\s*\(b\.callLogs\[0\]\?\.calledAt\.getTime\(\) \?\? 0\) -/.test(src));

  // The export is a dial list on every view, past included (a re-export is a
  // second pass through the dialer), so the floor applies to the file itself.
  const exp = stripComments(read("src/app/api/call-queue/export/route.ts"));
  const expSel = exp.search(/const selected = \(await selectQueueLeads\(session\.user\.id, query, now\)\)\.filter\(\(b\) =>\s*isCallableProspect\(b\.reviewCount\)\s*\);/);
  check("8h the CSV export reads the same selection and drops under-floor rows on every view, before any is stamped or cleared",
    expSel !== -1 && expSel < exp.indexOf("const markableIds") && (exp.match(/selectQueueLeads\(/g) ?? []).length === 1);

  const cal = stripComments(read("src/app/api/calendar/route.ts"));
  check("8i the calendar's cold-call count applies the same floor as today's queue",
    /select: \{ status: true, nextActionAt: true, followUpUntil: true, reviewCount: true \}/.test(cal) &&
      /const coldCount = callable\.filter\(\s*\(b\) =>\s*isCallableProspect\(b\.reviewCount\) &&\s*isInQueue\(/.test(cal));

  // The row colour follows the same rule as the order: a cold call approved
  // yesterday is not "overdue" while it sits among today's cold calls.
  const queueRoute = stripComments(read("src/app/api/call-queue/route.ts"));
  check("8j the queue colours each row by the rule it is ordered by (todayCore)",
    /urgency: urgency\(\s*todayCore\(/.test(queueRoute) && /compareQueue\(todayCore\(a\), todayCore\(b\), now\)/.test(stripComments(read("src/lib/call-queue-query.ts"))));
}

// ── 9 · The two opportunities routes ─────────────────────────────────────────
{
  const DESC = /orderBy: \[\s*\{ reviewCount: \{ sort: "desc", nulls: "last" \} \},\s*\{ rating: \{ sort: "desc", nulls: "last" \} \},/;
  for (const f of ["src/app/api/opportunities/daily/route.ts", "src/app/api/opportunities/generate/route.ts"]) {
    const src = read(f);
    check(`9a ${f} no longer sorts review count ascending`, !/reviewCount:\s*"asc"/.test(src));
    check(`9b ${f} sorts most reviews first, then rating, nulls last`, DESC.test(src));
  }
  check("9c the daily route keeps its createdAt tiebreak",
    /\{ rating: \{ sort: "desc", nulls: "last" \} \},\s*\{ createdAt: "desc" \},/.test(read("src/app/api/opportunities/daily/route.ts")));
}

// ── 10 · No trace of the old score ───────────────────────────────────────────
{
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(f) && /opportunityScore|upsell candidate|Strong presence|Thin review volume|Modest review volume|Opportunity score/.test(readFileSync(p, "utf8"))) {
        offenders.push(relative(ROOT, p));
      }
    }
  };
  walk(join(ROOT, "src"));
  check("10a no source file references opportunityScore or its labels", offenders.length === 0, offenders.join(", "));
  const dash = stripComments(read("src/app/(dashboard)/dashboard/page.tsx"));
  check("10b the dashboard's private copy of the weakness score is gone", !/score \+=/.test(dash) && !/No reviews yet/.test(dash));
  check("10c the dashboard uses the shared floor, order and labels; the weakness line is the gaps joined and nothing else (no fallback)",
    /\.filter\(\(b\) => isCallableProspect\(b\.reviewCount\)\)/.test(dash) && /compareProspects\(/.test(dash) && /weakness: gapsFor\(b\.rating \?\? 0, Boolean\(b\.website\)\)\.join\(", "\),/.test(dash));
  const biz = stripComments(read("src/app/(dashboard)/businesses/page.tsx"));
  check("10d the Opportunities sort is by reviews, not a score", /useState<"reviews" \| "rating">\("reviews"\)/.test(biz) && !/"score"/.test(biz));
  check("10e the SDR batch route builds no score", !/\bscore:/.test(stripComments(read("src/app/api/sdr/batches/route.ts"))));
}

// ── Report ───────────────────────────────────────────────────────────────────
if (failures.length > 0) {
  console.error(`\n✗ verify-prospect-ranking: ${failures.length} FAILED, ${pass} passed\n`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  console.error("");
  process.exit(1);
}
console.log(`✓ verify-prospect-ranking: ${pass} assertions passed`);
