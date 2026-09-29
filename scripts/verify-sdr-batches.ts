// THE SDR SPLIT IS LOAD-BEARING — five setters, one pool, zero double-dials.
//
//   node_modules/.bin/tsx scripts/verify-sdr-batches.ts
//   npm run verify:sdr
//
// What is proven here, offline, from the pure parts of src/lib/sdr-batches.ts:
//   A  regions partition the rotation — every metro in exactly one, none lost
//   B  the roster schema accepts the spec'd split and rejects every bad shape
//   C  the filename is the one he asked for, byte for byte
//   D  the pick is deterministic, region-bound, dialable-only, never under the
//      review floor, ordered east → west → biggest market → most reviews, and
//      two lines that split a niche by region never touch the same row
//   E  the routes carry the guards (source scans, the same way verify-dial-
//      status pins the generator) and the resurface predicate refuses an
//      assigned business
//
// Every assertion feeds one counter and the process exits non-zero on it.

import { readFileSync } from "fs";
import { join } from "path";
import { REGIONS, metrosInRegions, regionOfMetro, METRO_SIZE, type Region } from "../src/lib/call-timing";
import { LOCALITY_PARENT, LOCALITY_BAND_OVERRIDES } from "../src/lib/localities";
import { NA_METROS } from "../src/lib/crm";
import { resurfacesIntoFreshBatch } from "../src/lib/dial-status";
import {
  DEFAULT_SDR_ASSIGNMENTS,
  DEFAULT_SDR_BATCH_SIZE,
  MAX_SDR_ASSIGNMENTS,
  MAX_SDR_BATCH_SIZE,
  SDR_NICHES,
  assignmentLabel,
  batchZipName,
  parseAssignments,
  pickForAssignment,
  pullCostUsd,
  sdrAssignmentsSchema,
  sdrFilename,
  slug,
  type PoolPick,
  type SdrAssignment,
} from "../src/lib/sdr-batches";

let pass = 0;
const failures: string[] = [];
const check = (name: string, cond: boolean, detail = "") => {
  if (cond) pass++;
  else failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
};
const eq = (name: string, a: unknown, b: unknown) =>
  check(name, JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const ROOT = join(__dirname, "..");
// A locality's band is its parent's unless overridden — the rule verify-metros
// L11 states — so every check here reads bands the way the code does.
const bandOf = (m: string): number =>
  METRO_SIZE[m] ?? LOCALITY_BAND_OVERRIDES[m] ?? METRO_SIZE[LOCALITY_PARENT[m] ?? ""] ?? 3;
const read = (p: string): string => readFileSync(join(ROOT, p), "utf8");

// ── A · Regions partition the rotation ───────────────────────────────────────
{
  const unmapped = NA_METROS.filter((m) => regionOfMetro(m) === null);
  check("A1 every rotation metro has a region", unmapped.length === 0, unmapped.join(", "));

  const perRegion = REGIONS.map((r) => metrosInRegions([r]));
  const union = new Set(perRegion.flat());
  eq("A2a the four regions together are the whole rotation", union.size, NA_METROS.length);
  eq("A2b no metro sits in two regions", perRegion.flat().length, union.size);
  const all = metrosInRegions([...REGIONS]);
  eq("A2c metrosInRegions(all) is the whole rotation", all.length, NA_METROS.length);

  // Biggest markets first — the same size order the daily generator sources in.
  let ordered = true;
  for (let i = 1; i < all.length; i++) if (bandOf(all[i]) < bandOf(all[i - 1])) ordered = false;
  check("A3 metrosInRegions is size-ordered, majors first", ordered);
  eq("A3b opens on New York", all[0], "New York, NY");

  // Spot checks pinned by zone, including the DST traps: a base offset places a
  // city, DST does not move it.
  const want: [string, Region][] = [
    ["New York, NY", "east"], ["Toronto, ON", "east"], ["Halifax, NS", "east"], ["Indianapolis, IN", "east"],
    ["Detroit, MI", "east"], ["Chicago, IL", "central"], ["Regina, SK", "central"], ["Winnipeg, MB", "central"],
    ["Denver, CO", "mountain"], ["Phoenix, AZ", "mountain"], ["Calgary, AB", "mountain"],
    ["Los Angeles, CA", "pacific"], ["Vancouver, BC", "pacific"], ["Seattle, WA", "pacific"],
  ];
  for (const [m, r] of want) eq(`A4 ${m} is ${r}`, regionOfMetro(m), r);
  eq("A5 a city outside the rotation has no region", regionOfMetro("Atlantis, XX"), null);

  // The spec's split: "Eastern" vs "Central + Mountain + Pacific" must be a
  // clean cut of the roofing pool.
  const east = new Set(metrosInRegions(["east"]));
  const west = metrosInRegions(["central", "mountain", "pacific"]);
  check("A6 east and central+mountain+pacific are disjoint", west.every((m) => !east.has(m)));
  eq("A6b and together they are everything", east.size + west.length, NA_METROS.length);
}

// ── B · The roster schema ────────────────────────────────────────────────────
{
  const d = parseAssignments(DEFAULT_SDR_ASSIGNMENTS);
  check("B1 the default roster parses", d !== null);
  eq("B1b six lines for five setters", d?.length, 6);
  eq("B1c five distinct setters", new Set((d ?? []).map((l) => l.sdr)).size, 5);
  eq("B1d 3,750 a week across the roster", (d ?? []).reduce((n, l) => n + l.size, 0), 5 * DEFAULT_SDR_BATCH_SIZE);
  const roofing = (d ?? []).filter((l) => l.niche === "Roofing");
  eq("B2 roofing has three setters — it is half the pool", roofing.length, 3);
  eq("B2b one takes east", roofing[0]?.regions, ["east"]);
  eq("B2c one takes central+mountain+pacific", roofing[1]?.regions, ["central", "mountain", "pacific"]);
  eq("B2c' the third takes the leftovers, all regions", roofing[2]?.regions, [...REGIONS]);
  check("B2c'' the three roofing setters are three different people", new Set(roofing.map((l) => l.sdr)).size === 3);
  for (const niche of ["Garage Door Repair", "Pest Control", "Water Damage Restoration"]) {
    const l = (d ?? []).find((x) => x.niche === niche);
    eq(`B2d ${niche} takes all regions`, l?.regions, [...REGIONS]);
  }
  // Garage door merges with pest control under one setter: same name, two
  // lines, two files, and the two sizes add up to one setter's week.
  const garage = (d ?? []).find((l) => l.niche === "Garage Door Repair");
  const pest = (d ?? []).find((l) => l.niche === "Pest Control");
  eq("B2f garage door and pest control share a setter", garage?.sdr, pest?.sdr);
  eq("B2g and their sizes add up to one week", (garage?.size ?? 0) + (pest?.size ?? 0), DEFAULT_SDR_BATCH_SIZE);
  check("B2h water damage has its own setter", (d ?? []).find((l) => l.niche === "Water Damage Restoration")?.sdr !== garage?.sdr);
  eq("B2e the four niches, in the order he listed them", [...SDR_NICHES], ["Roofing", "Garage Door Repair", "Pest Control", "Water Damage Restoration"]);

  const ok = (v: unknown) => sdrAssignmentsSchema.safeParse(v).success;
  const line = (patch: Partial<Record<string, unknown>>) => [{ sdr: "Maria", niche: "Pest Control", regions: ["east"], size: 750, ...patch }];
  check("B3a rejects a niche off the list", !ok(line({ niche: "HVAC" })));
  check("B3b rejects no regions", !ok(line({ regions: [] })));
  check("B3c rejects an unknown region", !ok(line({ regions: ["atlantic"] })));
  check("B3d rejects size 0", !ok(line({ size: 0 })));
  check("B3e rejects a fractional size", !ok(line({ size: 7.5 })));
  check(`B3f rejects size above ${MAX_SDR_BATCH_SIZE}`, !ok(line({ size: MAX_SDR_BATCH_SIZE + 1 })));
  check("B3g rejects a blank name", !ok(line({ sdr: "   " })));
  check(`B3h rejects more than ${MAX_SDR_ASSIGNMENTS} lines`, !ok(Array.from({ length: MAX_SDR_ASSIGNMENTS + 1 }, () => line({})[0])));
  check("B3i accepts a plain valid line", ok(line({})));

  const norm = parseAssignments(line({ regions: ["pacific", "east", "east", "central"] }));
  eq("B4 regions come back deduped and east→west", norm?.[0].regions, ["east", "central", "pacific"]);
  eq("B4b the name is trimmed", parseAssignments(line({ sdr: "  Maria " }))?.[0].sdr, "Maria");

  eq("B5a null stored → null (caller falls back to defaults)", parseAssignments(null), null);
  eq("B5b undefined → null", parseAssignments(undefined), null);
  eq("B5c garbage → null, never a half-loaded roster", parseAssignments({ nope: 1 }), null);
  eq("B5d a bad line poisons the whole list", parseAssignments([...line({}), ...line({ niche: "HVAC" })]), null);

  // The quoted cost is the sweep's measurement, not an estimate: 30,889 billed
  // pages across the 1,706-place rotation at the Enterprise rate. Pinned so
  // the price or the per-place figures cannot drift without someone noticing.
  const whole = SDR_NICHES.reduce((n, niche) => n + pullCostUsd(niche, NA_METROS.length), 0);
  check("B7 pulling the whole rotation quotes what the sweep measured (≈ $1,081)",
    Math.abs(whole - 1081) < 15, `quoted $${whole.toFixed(0)}`);
  eq("B7b a niche with nothing left to pull costs nothing", pullCostUsd("Roofing", 0), 0);

  eq("B6 label, one region", assignmentLabel({ niche: "Roofing", regions: ["east"] }), "Roofing · East");
  eq("B6b label, all regions", assignmentLabel({ niche: "Pest Control", regions: [...REGIONS] }), "Pest Control · All regions");
  eq("B6c label, three regions", assignmentLabel({ niche: "Roofing", regions: ["central", "mountain", "pacific"] }), "Roofing · Central, Mountain, Pacific");
}

// ── C · Filenames ────────────────────────────────────────────────────────────
{
  eq("C1 his exact example", sdrFilename("Maria", "Pest Control", "2026-09-14"), "sdr-maria-pest-control-2026-09-14.csv");
  eq("C2a slug of the long niche", slug("Water Damage Restoration"), "water-damage-restoration");
  eq("C2b slug strips accents and punctuation", slug("  José O'Brien "), "jose-o-brien");
  eq("C2c slug of a name with digits", slug("SDR 1"), "sdr-1");
  eq("C3 a bad date is 'undated', never a path", sdrFilename("Maria", "Roofing", "../x"), "sdr-maria-roofing-undated.csv");
  eq("C3b an empty name still yields a filename", sdrFilename("", "Roofing", "2026-09-14"), "sdr-setter-roofing-2026-09-14.csv");
  eq("C4 the archive", batchZipName("2026-09-14"), "sdr-batches-2026-09-14.zip");
  check("C5 no filename contains a character GHL or a filesystem would choke on",
    /^[a-z0-9-]+\.csv$/.test(sdrFilename("Zoë / Ünal", "Water Damage Restoration", "2026-09-14")));
}

// ── D · The pick ─────────────────────────────────────────────────────────────
{
  // A synthetic pool: two metros per region across bands, five businesses each,
  // one of which has no dialable phone and one of which (k=2, 0 reviews) is
  // under the review floor. Ratings/reviews/website vary so the floor and the
  // most-reviews ordering are exercised — and website must not matter.
  const metros: string[] = [
    "New York, NY", "Halifax, NS", // east: band 1, band 3
    "Chicago, IL", "Fargo, ND", // central
    "Denver, CO", "Boise, ID", // mountain
    "Los Angeles, CA", "Spokane, WA", // pacific
  ];
  for (const m of metros) check(`D0 fixture metro ${m} is in the rotation`, regionOfMetro(m) !== null);
  type Row = PoolPick & { assignedTo: null; website: string | null };
  const pool: Row[] = [];
  let n = 0;
  for (const metro of metros) {
    for (let k = 0; k < 5; k++) {
      n++;
      pool.push({
        id: `p${String(n).padStart(3, "0")}`,
        metro,
        name: `${metro.split(",")[0]} Biz ${k}`,
        phone: k === 4 ? "555-01" : `(416) 555-${String(1000 + n).slice(-4)}`, // k=4 undialable
        website: k % 2 === 0 ? "https://x.example" : null,
        rating: [4.9, 3.8, 0, 4.5, 4.1][k],
        reviewCount: [300, 12, 0, 60, 5][k],
        assignedTo: null,
      });
    }
  }
  const dialable = pool.filter((r) => !r.phone.startsWith("555-01"));
  // What a line may take: dialable AND at or over the review floor (crm.ts).
  const eligible = dialable.filter((r) => (r.reviewCount ?? 0) >= 5);
  check("D0b the fixture has rows under the floor to exclude", eligible.length < dialable.length);
  const line = (patch: Partial<SdrAssignment>): SdrAssignment => ({ sdr: "T", niche: "Roofing", regions: ["east"], size: 750, ...patch });

  const eastPick = pickForAssignment(pool, line({ regions: ["east"] }));
  check("D1 only the line's regions", eastPick.every((r) => regionOfMetro(r.metro) === "east"));
  eq("D1b and all of them that are dialable and over the review floor", eastPick.length, eligible.filter((r) => regionOfMetro(r.metro) === "east").length);
  check("D2 no undialable phone is ever picked", pickForAssignment(pool, line({ regions: [...REGIONS] })).every((r) => !r.phone.startsWith("555-01")));
  check("D2b no row under 5 reviews is ever picked", pickForAssignment(pool, line({ regions: [...REGIONS] })).every((r) => (r.reviewCount ?? 0) >= 5));
  check("D2c a missing website does not disqualify", eastPick.some((r) => r.website === null));

  const allPick = pickForAssignment(pool, line({ regions: [...REGIONS] }));
  const regionIdx = (r: PoolPick) => REGIONS.indexOf(regionOfMetro(r.metro)!);
  let eastToWest = true, bandOrdered = true;
  for (let i = 1; i < allPick.length; i++) {
    const a = allPick[i - 1], b = allPick[i];
    if (regionIdx(b) < regionIdx(a)) eastToWest = false;
    if (regionIdx(b) === regionIdx(a) && bandOf(b.metro) < bandOf(a.metro)) bandOrdered = false;
  }
  check("D3a east → west, always", eastToWest);
  check("D3b inside a region, biggest market first", bandOrdered);
  eq("D3c the file opens in New York", allPick[0].metro, "New York, NY");
  eq("D3d and closes in the Pacific", regionOfMetro(allPick[allPick.length - 1].metro), "pacific");
  // Inside one metro, established businesses first: 300 reviews (k=0), then 60
  // (k=3), then 12 (k=1). The 0-review business (k=2) is not in the file at all.
  const ny = allPick.filter((r) => r.metro === "New York, NY").map((r) => r.name);
  eq("D3e inside a metro the most-reviewed business comes first", ny, ["New York Biz 0", "New York Biz 3", "New York Biz 1"]);

  eq("D4 the weekly size caps the pick", pickForAssignment(pool, line({ regions: [...REGIONS], size: 7 })).length, 7);
  eq("D4b a size larger than the pool returns every eligible row", pickForAssignment(pool, line({ regions: [...REGIONS], size: 9999 })).length, eligible.length);

  const shuffled = [...pool].sort(() => (Math.random() < 0.5 ? -1 : 1));
  eq("D5 deterministic: a shuffled pool picks the same rows in the same order",
    pickForAssignment(shuffled, line({ regions: [...REGIONS] })).map((r) => r.id),
    allPick.map((r) => r.id));

  // The spec's roofing split — two lines, one pool, no row in both.
  const east = pickForAssignment(pool, line({ sdr: "SDR 1", regions: ["east"] }));
  const west = pickForAssignment(pool, line({ sdr: "SDR 2", regions: ["central", "mountain", "pacific"] }));
  const eastIds = new Set(east.map((r) => r.id));
  check("D6 east and west lines never share a row", west.every((r) => !eastIds.has(r.id)));
  eq("D6b and together they take every eligible row", east.length + west.length, eligible.length);

  eq("D7 an empty pool picks nothing", pickForAssignment([], line({})).length, 0);
}

// ── E · The guards in the routes and the predicate ───────────────────────────
{
  const gen = read("src/app/api/opportunities/generate/route.ts");
  check("E1a the daily generator reads the SDR pool", /prisma\.sdrProspect\.findMany/.test(gen));
  check("E1b and excludes every pooled place", /for \(const p of pooled\) exclude\.add\(p\.googlePlaceId\)/.test(gen));
  check("E1c and feeds assignedTo to the resurface predicate", /assignedTo: true/.test(gen));

  const batches = read("src/app/api/sdr/batches/route.ts");
  check("E2 the claim requires assignedTo IS NULL", /updateMany\(\{\s*where: \{ id: \{ in: [^}]+\}, userId, assignedTo: null \}/.test(batches));
  check("E3 picked places are checked against EVERY Business row before claiming", /prisma\.business\.findMany\(\{\s*where: \{ userId, googlePlaceId: \{ in: picked0/.test(batches));
  check("E4a exported rows are flipped through the shared dial-status writer", /recordDialStatusBulk\(tx, \{ businessIds: ids, userId, status: "dialed", source: "export"/.test(batches));
  check("E4b and cleared, like the daily export", /data: \{ deletedAt: at \}/.test(batches));
  check("E4c the Business row is stamped with the setter", /assignedTo: line\.sdr,\s*assignedAt: at,/.test(batches));
  check("E4d the file is built by the existing CSV builder", /buildCallQueueCsv\(created\.map\(toExportLead\)/.test(batches));
  check("E4e angles go through the gated writer", /writeAngles\(prospects, line\.niche\)/.test(batches));

  const poolRoute = read("src/app/api/sdr/pool/route.ts");
  check("E5a the pull excludes every place with a Business row of any kind", /googlePlaceId: \{ not: null \}/.test(poolRoute) && /exclude\.has\(p\.placeId\)/.test(poolRoute));
  check("E5b the pull keeps only dialable numbers", /if \(!normalizePhone\(p\.phone\)\) continue;/.test(poolRoute));
  check("E5c the pull uses the niche's phrasings", /queriesForNiche\(niche\)/.test(poolRoute));

  for (const f of ["src/app/api/sdr/batches/route.ts", "src/app/api/sdr/pool/route.ts", "src/app/api/sdr/assignments/route.ts"]) {
    check(`E7 no hard delete in ${f}`, !/\.delete(Many)?\(/.test(read(f)) && !/DELETE FROM/i.test(read(f)));
  }

  // The predicate: an assigned business never resurfaces, even in the one
  // shape that otherwise would (fresh, live, DECLINED, cooled down).
  const longAgo = new Date(Date.now() - 200 * 86_400_000);
  const cutoff = new Date(Date.now() - 90 * 86_400_000);
  const shape = { dialStatus: "fresh", status: "DECLINED", declinedAt: longAgo, deletedAt: null };
  check("E6 control: the resurfaceable shape does resurface", resurfacesIntoFreshBatch(shape, cutoff));
  check("E6b the same shape with assignedTo set does NOT", !resurfacesIntoFreshBatch({ ...shape, assignedTo: "Maria" }, cutoff));
  check("E6c an empty-string assignee reads as unassigned", resurfacesIntoFreshBatch({ ...shape, assignedTo: "" }, cutoff));
}

// ── Report ───────────────────────────────────────────────────────────────────
if (failures.length > 0) {
  console.error(`\n✗ verify-sdr-batches: ${failures.length} FAILED, ${pass} passed\n`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  console.error("");
  process.exit(1);
}
console.log(`✓ verify-sdr-batches: ${pass} assertions passed`);
