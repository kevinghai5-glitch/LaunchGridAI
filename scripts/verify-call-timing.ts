// EXHAUSTIVE proof of the cold-call time-zone gating — every hour, every metro,
// both DST states. Run: node_modules/.bin/tsx scripts/verify-call-timing.ts
//
// Rule under test, in two layers:
//   THE LAW — Canada (CRTC) weekdays 09:00-21:30, weekends 10:00-18:00; the US
//     (federal TCPA/TSR) 08:00-21:00 daily. Recipient's local time, both.
//   THE SOP — callable = local 8am-5pm; peak = 8/10/16 (tier 2), the three
//     windows a trade owner actually answers in: before the front desk arrives,
//     the mid-morning lull, and 4-5 once the office empties and they come back
//     off the job. Other callable hours are tier 1, else tier 0. Noon is
//     deliberately NEITHER peak nor excluded: one source reads lunch as the
//     gatekeeper being away, another as the owner being away, and nobody has
//     measured it.
// The law is checked first: an hour it forbids is tier 0 however good the SOP
// thinks it is. 08:00 is therefore PEAK in Los Angeles and BARRED in Vancouver.

import { orderMetrosByCallTime, metroCallTier, localHourInMetro, METRO_TIMEZONES } from "../src/lib/call-timing";
import { NA_METROS } from "../src/lib/crm";

// The three windows a home-services owner answers in: before 9, the mid-morning
// lull, and 4-5 once the office empties. Noon is NOT among them — the sources
// disagree on it, so it is callable and unranked. Reimplemented here from the
// stated rule, never imported.
const PEAK = new Set([8, 10, 16]);
const GOOD = new Set([9, 11, 12, 13, 14, 15]);

// Country and legal window are REIMPLEMENTED here from the published rules
// rather than imported from call-timing. A sweep that asks the code under test
// what it expects agrees with itself no matter how wrong it is.
const CA_SUFFIX = /, (ON|BC|AB|SK|MB|QC|NS|NB|NL|PE|YT|NT|NU)$/;

// Weekend in the METRO's own zone, not the machine's — Canada's floor moves on
// Sat/Sun, and at 00:30 Monday in Toronto it is still Sunday in Vancouver.
function localWeekend(metro: string, now: Date): boolean {
  const d = new Intl.DateTimeFormat("en-US", {
    timeZone: METRO_TIMEZONES[metro],
    weekday: "short",
  }).format(now);
  return d === "Sat" || d === "Sun";
}

// [first, last] local hour a call may legally BEGIN in this metro today.
function legalBounds(metro: string, now: Date): [number, number] {
  if (!CA_SUFFIX.test(metro)) return [8, 20];
  return localWeekend(metro, now) ? [10, 17] : [9, 21];
}

function expectedTier(metro: string, h: number, now: Date): number {
  const [first, last] = legalBounds(metro, now);
  if (h < first || h > last) return 0; // the law, before anything else
  return PEAK.has(h) ? 2 : GOOD.has(h) ? 1 : 0;
}

// This file used to COUNT its failures, print them, and exit 0 regardless — a
// validator that structurally cannot fail is not a validator, it is a report.
// Every assertion now feeds this counter and the process exits non-zero on it,
// so `npm run verify:all` (and any CI) actually stops when the gating breaks.
let failures = 0;
function fail(message: string): void {
  failures += 1;
  console.error(`  ✗ FAIL  ${message}`);
}

// 0) Every metro maps to a time zone.
const unmapped = NA_METROS.filter((m) => !METRO_TIMEZONES[m]);
console.log(`Metros mapped: ${NA_METROS.length - unmapped.length}/${NA_METROS.length}` +
  (unmapped.length ? ` — UNMAPPED: ${unmapped.join(", ")}` : " ✓"));
// An unmapped metro silently falls out of every call-time ordering, so it is a
// hard failure, not a footnote.
if (unmapped.length) fail(`${unmapped.length} metro(s) have no time zone: ${unmapped.join(", ")}`);

// 1) INVARIANT SWEEP — the real "works for ALL times" proof. Every 30 minutes
//    across a full SUMMER week and a full WINTER week (covers all 24 local hours
//    in both DST states): the tier must equal the rule computed straight from
//    the local hour. Zero mismatches = correct always.
//
//    Swept per ZONE, not per place. The tier is a pure function of (zone, instant,
//    country) and every zone in the map sits in exactly one country, so one
//    representative per zone IS the exhaustive proof — at 1,700 places the
//    per-place version took two minutes and proved nothing extra. What is
//    checked per place instead: that it maps to a swept zone, and that at eight
//    instants across both seasons it answers exactly as its zone's
//    representative does. A place that somehow differed from its own zone would
//    fail there.
function invariantSweep() {
  const repOf = new Map<string, string>();
  for (const m of NA_METROS) {
    const tz = METRO_TIMEZONES[m];
    if (tz && !repOf.has(tz)) repOf.set(tz, m);
  }
  // One country per zone — the premise the per-zone sweep rests on.
  for (const [tz] of Array.from(repOf)) {
    const countries = new Set(NA_METROS.filter((m) => METRO_TIMEZONES[m] === tz).map((m) => (CA_SUFFIX.test(m) ? "CA" : "US")));
    if (countries.size !== 1) fail(`zone ${tz} spans both countries — the per-zone sweep cannot stand in for per-place`);
  }

  let checks = 0, fails = 0;
  const mismatches: string[] = [];
  const reps = Array.from(repOf.values());
  for (const base of ["2026-07-01T00:00:00Z", "2026-01-01T00:00:00Z"]) {
    const start = new Date(base).getTime();
    for (let min = 0; min < 7 * 24 * 60; min += 30) {
      const now = new Date(start + min * 60000);
      for (const m of reps) {
        const h = localHourInMetro(m, now);
        checks++;
        if (h == null) { fails++; mismatches.push(`NULL ${m}`); continue; }
        const got = metroCallTier(m, now);
        const exp = expectedTier(m, h, now);
        if (got !== exp && mismatches.length < 10) mismatches.push(`${m} @${now.toISOString()} h=${h} got=${got} exp=${exp}`);
        if (got !== exp) fails++;
      }
    }
  }
  console.log(`\nINVARIANT SWEEP — ${checks.toLocaleString()} checks (summer+winter, every 30 min, ${reps.length} zones standing for ${NA_METROS.length} places): ${fails} failures ${fails === 0 ? "✓ CORRECT AT ALL TIMES" : "✗"}`);
  mismatches.forEach((s) => console.log("   " + s));
  if (fails) fail(`invariant sweep: ${fails}/${checks} tier mismatches (first ${mismatches.length} shown above)`);
  // A sweep that checked nothing is also a broken sweep — it would "pass" an
  // empty metro list forever.
  if (checks === 0) fail("invariant sweep ran ZERO checks — the metro list or the date range is empty");

  // Every place answers as its zone's representative does, at eight instants
  // that land on both seasons, a weekday and a weekend, a barred hour and a
  // peak one.
  const instants = [
    "2026-07-13T12:00:00Z", "2026-07-13T15:00:00Z", "2026-07-13T20:00:00Z", "2026-07-11T14:00:00Z",
    "2026-01-12T13:00:00Z", "2026-01-12T16:00:00Z", "2026-01-12T21:00:00Z", "2026-01-10T15:00:00Z",
  ].map((s) => new Date(s));
  let placeChecks = 0;
  const off: string[] = [];
  for (const m of NA_METROS) {
    const rep = repOf.get(METRO_TIMEZONES[m]);
    if (!rep) { off.push(`${m}: zone not swept`); continue; }
    for (const now of instants) {
      placeChecks++;
      if (metroCallTier(m, now) !== metroCallTier(rep, now) && off.length < 8) off.push(`${m} ≠ ${rep} @${now.toISOString()}`);
    }
  }
  console.log(`PER-PLACE — ${placeChecks.toLocaleString()} checks (${NA_METROS.length} places × ${instants.length} instants against their zone): ${off.length === 0 ? "✓" : "✗"}`);
  off.forEach((s) => console.log("   " + s));
  if (off.length) fail(`per-place: ${off.length} place(s) disagree with their zone's representative`);
  if (placeChecks === 0) fail("per-place sweep ran ZERO checks");
}

// 2) 24-hour visual table per season (one sample metro per US zone).
function hourlyTable(label: string, dayIso: string) {
  const zones: [string, string][] = [
    ["ET", "New York, NY"], ["CT", "Chicago, IL"], ["MT", "Denver, CO"], ["AZ", "Phoenix, AZ"], ["PT", "Los Angeles, CA"],
  ];
  console.log(`\n${label} — local hour + mark per zone (* peak, · good, blank = don't call):`);
  console.log("  UTC " + zones.map((z) => z[0].padStart(6)).join(""));
  const start = new Date(dayIso).getTime();
  for (let hr = 0; hr < 24; hr++) {
    const now = new Date(start + hr * 3600000);
    const cells = zones.map(([, m]) => {
      const h = localHourInMetro(m, now)!;
      const t = metroCallTier(m, now);
      return `${String(h).padStart(2)}${t === 2 ? "*" : t === 1 ? "·" : " "}`.padStart(6);
    });
    console.log("  " + String(now.getUTCHours()).padStart(2) + "h " + cells.join(""));
  }
}

// 3) Boundary hours — confirm the window edges (7→8, 11→12→13, 16→17), and that
//    the 08:00 edge lands DIFFERENTLY either side of the border. New York and
//    Toronto are both Eastern: same zone, same local clock, different floor. If
//    those two ever agree at 08:00, the legal gate has stopped applying.
function boundaries() {
  console.log("\nBOUNDARY CHECK (Eastern, summer) — expect: 7 no, 8 PEAK, 10 PEAK, 11 good, 12 good, 13 good, 16 PEAK, 17 no:");
  for (const h of [7, 8, 10, 11, 12, 13, 16, 17]) {
    // 2026-07-15 is a WEDNESDAY. h:00 EDT = (h+4):00 UTC
    const now = new Date(Date.UTC(2026, 6, 15, h + 4, 0, 0));
    const got = metroCallTier("New York, NY", now);
    const exp = expectedTier("New York, NY", h, now);
    console.log(`   local ${String(h).padStart(2)}:00 → tier ${got}`);
    // The header above states the expectation in words; assert it in code so the
    // words cannot drift away from the behaviour unnoticed.
    if (got !== exp) fail(`boundary hour ${h}:00 ET — expected tier ${exp}, got ${got}`);
  }

  console.log("  CROSS-BORDER, SAME CLOCK (Toronto, weekday) — expect: 8 barred, 9 good, 12 good, 16 PEAK:");
  for (const [h, want] of [[8, 0], [9, 1], [12, 1], [16, 2]] as const) {
    const now = new Date(Date.UTC(2026, 6, 15, h + 4, 0, 0));
    const got = metroCallTier("Toronto, ON", now);
    console.log(`   local ${String(h).padStart(2)}:00 → tier ${got}`);
    if (got !== want) fail(`Toronto boundary ${h}:00 — expected tier ${want}, got ${got}`);
  }
  const eightAm = new Date(Date.UTC(2026, 6, 15, 12, 0, 0)); // 08:00 EDT
  if (metroCallTier("New York, NY", eightAm) === metroCallTier("Toronto, ON", eightAm))
    fail("08:00 Eastern must differ between New York (legal, peak) and Toronto (barred by the CRTC floor)");
}

// 4) Overnight fallback — nobody callable, still returns soonest-to-open first.
function fallback() {
  const now = new Date("2026-07-23T08:00:00Z"); // 4am ET / 1am PT
  const { metros, anyCallable } = orderMetrosByCallTime(NA_METROS, now, 0);
  console.log(`\nFALLBACK @ 4am ET: anyCallable=${anyCallable}, first=${metros[0]} (opens soonest)`);
  // At 4am ET / 1am PT nothing in North America is inside the 8-5 window.
  if (anyCallable) fail("fallback: something was reported callable at 4am ET / 1am PT");
  // The fallback must still hand back a full, ordered list — an empty queue is
  // how the caller ends up with nobody to dial.
  if (metros.length !== NA_METROS.length)
    fail(`fallback: returned ${metros.length} metros, expected all ${NA_METROS.length}`);
  // "Soonest to open" is the FEWEST HOURS until this metro's own next LEGALLY
  // callable hour. It is no longer "whichever is furthest into its own day":
  // that shortcut held only while every metro shared an 08:00 floor. At 4am ET
  // Halifax is already at 5am but may not be dialled until 9 — a 4-hour wait —
  // while New York is at 4am and may be dialled at 8, also 4 hours. The Atlantic
  // head start is exactly cancelled by the CRTC floor, so the old assertion
  // failed on an ordering that was correct.
  //
  // Derived from the rules restated at the top of this file, and ties are
  // accepted, because with two different floors in the rotation ties are normal.
  const hoursToOpen = (m: string): number => {
    const h = localHourInMetro(m, now);
    if (h == null) return 99;
    const [first, last] = legalBounds(m, now);
    let best = 99;
    for (const c of [8, 9, 10, 11, 13, 14, 15, 16]) {
      if (c < first || c > last) continue;
      let d = c - h;
      if (d < 0) d += 24;
      best = Math.min(best, d);
    }
    return best;
  };
  const minWait = Math.min(...NA_METROS.map(hoursToOpen));
  if (hoursToOpen(metros[0]) !== minWait)
    fail(`fallback: first metro "${metros[0]}" waits ${hoursToOpen(metros[0])}h, but the soonest opens in ${minWait}h`);
}

invariantSweep();
hourlyTable("SUMMER (Jul 23, DST on)", "2026-07-23T04:00:00Z");
hourlyTable("WINTER (Jan 15, DST off — watch AZ vs MT/PT shift)", "2026-01-15T05:00:00Z");
boundaries();
fallback();

console.log(`\n${failures === 0 ? "ALL CHECKS PASSED" : `${failures} CHECK(S) FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
