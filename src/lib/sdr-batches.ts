// SDR batches — per-setter list splitting for the call queue export.
//
// Five part-time setters each get their own weekly CSV, and no two of them may
// ever be served the same business. The split is written as a ROSTER: one line
// per setter saying which niche, which regions, how many a week. The pool of
// businesses is pulled from Google Places once per (niche, metro) and lives in
// SdrProspect; a batch is a pure DB split of that pool, so the weekly action
// costs nothing and takes seconds.
//
// Everything in this file is PURE — no DB, no session, no fetch — so the whole
// split is verifiable offline (scripts/verify-sdr-batches.ts) rather than only
// observable by generating five files and diffing them by hand.
//
// THE DOUBLE-DIAL GUARD is not in this file; it is the shape of the data:
//   · a pool row is claimed with an UPDATE whose WHERE carries assignedTo IS
//     NULL, so two batches racing for the same row cannot both win it
//   · the claim creates a Business row stamped assignedTo, which the daily
//     generator's exclude-set and resurfacesIntoFreshBatch both refuse forever —
//     dialed, dead, revived, it makes no difference
//   · the pool never re-pulls a place that has a Business row of any kind, so a
//     business Kevin already has in his own queue is never handed to a setter
// Overlapping roster lines are therefore ALLOWED (two setters on Pest Control is
// a legitimate choice for the deepest pool): the first line in roster order
// takes the top of the pool, the next takes what is left. Non-overlap is a
// property of the claim, not of the config.

import { z } from "zod";
import { REGIONS, REGION_LABEL, regionOfMetro, METRO_SIZE, type Region } from "@/lib/call-timing";
import { compareProspects, isCallableProspect } from "@/lib/crm";
import { normalizePhone } from "@/lib/call-queue-csv";

/**
 * THE SDR PROGRAM IS PAUSED. With this false, the call-queue page's toggle
 * opens the Lead generator card instead of the SDR panel and is labelled
 * "Lead generator". Flip it to true and the toggle, its label and the SdrPanel
 * come back exactly as they were. Nothing SDR is deleted while it is off: the
 * panel, its routes, the roster and the pool are all still here.
 */
export const SDR_PANEL_ENABLED = false;

// ---------------------------------------------------------------------------
// The four niches. These four only — the roster's niche picker offers nothing
// else, and the pool is pulled for nothing else.
// ---------------------------------------------------------------------------

export const SDR_NICHES = [
  "Roofing",
  "Garage Door Repair",
  "Pest Control",
  "Water Damage Restoration",
] as const;
export type SdrNiche = (typeof SDR_NICHES)[number];

// ---------------------------------------------------------------------------
// What a pull costs — quoted before the button is pressed
// ---------------------------------------------------------------------------

/** Text Search, Enterprise SKU, per request (the pool's lean field mask keeps
 *  it off the Atmosphere tier). USD. */
export const PLACES_PAGE_USD = 0.035;

/** Billed pages per place, ALL phrasings of the niche included — measured by
 *  the IDs-only sweep across the full 1,706-place rotation (Sep 14 2026), not
 *  estimated. A roofing query fills its 60 in most suburbs and runs 4-5 pages;
 *  a garage-door query in the same suburb is done in two. These are the
 *  numbers the panel multiplies out, so they must be re-measured if the
 *  rotation or the phrasings change. */
export const PAGES_PER_PLACE: Record<SdrNiche, number> = {
  "Roofing": 4.52, //                 7,711 pages / 1,706 places, one phrasing
  "Garage Door Repair": 4.99, //      8,515 — two phrasings (4,856 + 3,659)
  "Pest Control": 2.65, //            4,526 — one phrasing; most suburbs are done in two pages
  "Water Damage Restoration": 5.94, // 10,137 — two phrasings (6,243 + 3,894)
};

/** Dollars to pull `places` more places for a niche. */
export function pullCostUsd(niche: SdrNiche, places: number): number {
  return places * PAGES_PER_PLACE[niche] * PLACES_PAGE_USD;
}

// ---------------------------------------------------------------------------
// The roster
// ---------------------------------------------------------------------------

/** A week at 150 dials a day with retries. */
export const DEFAULT_SDR_BATCH_SIZE = 750;
/** Upper bound on one line's weekly size. The whole four-niche pool is ~23k, so
 *  nothing above this is a real request; it is a typo. */
export const MAX_SDR_BATCH_SIZE = 5000;
export const MAX_SDR_ASSIGNMENTS = 12;

const regionOrder = (r: Region): number => REGIONS.indexOf(r);

export const sdrAssignmentSchema = z.object({
  /** The setter's name as it should appear in the filename: "Maria". */
  sdr: z.string().trim().min(1).max(40),
  niche: z.enum(SDR_NICHES),
  // Deduped and put in east→west order so two saves of the same roster are
  // byte-identical and the label reads the same way every time.
  regions: z
    .array(z.enum(REGIONS))
    .min(1)
    .transform((rs) => Array.from(new Set(rs)).sort((a, b) => regionOrder(a) - regionOrder(b))),
  size: z.number().int().min(1).max(MAX_SDR_BATCH_SIZE),
});
export const sdrAssignmentsSchema = z.array(sdrAssignmentSchema).max(MAX_SDR_ASSIGNMENTS);
export type SdrAssignment = z.infer<typeof sdrAssignmentSchema>;

const ALL_REGIONS: Region[] = [...REGIONS];

/** The split, sized from the Sep 14 2026 sweep of the full rotation:
 *
 *    Roofing                  55,219   half of it East
 *    Garage Door Repair       14,357
 *    Pest Control             22,614
 *    Water Damage Restoration 25,381
 *
 *  Roofing gets three setters — it is half the whole pool. SDR 1 and 2 keep
 *  the East / West split so each works one side of the clock; SDR 3 takes all
 *  regions, which in roster order means the leftovers, east first, so nobody
 *  idles when one side runs dry. Garage door and pest control are one setter
 *  (SDR 4, two lines, two files) sized so both pools last about as long:
 *  14k at 300 a week and 23k at 450 a week are both ~48 weeks. Water at 750 is
 *  ~34 weeks. 3,750 a week across five people; 115k combined is ~31 weeks.
 *
 *  NOTE: those counts are every place the sweep found, BEFORE the review floor
 *  (crm.ts MIN_REVIEWS). pickForAssignment skips anything under it, so every
 *  runway figure above is now an upper bound; the share under the floor was
 *  not measured.
 *
 *  Names are placeholders — the operator types the real ones in. */
export const DEFAULT_SDR_ASSIGNMENTS: SdrAssignment[] = [
  { sdr: "SDR 1", niche: "Roofing", regions: ["east"], size: DEFAULT_SDR_BATCH_SIZE },
  { sdr: "SDR 2", niche: "Roofing", regions: ["central", "mountain", "pacific"], size: DEFAULT_SDR_BATCH_SIZE },
  { sdr: "SDR 3", niche: "Roofing", regions: ALL_REGIONS, size: DEFAULT_SDR_BATCH_SIZE },
  { sdr: "SDR 4", niche: "Garage Door Repair", regions: ALL_REGIONS, size: 300 },
  { sdr: "SDR 4", niche: "Pest Control", regions: ALL_REGIONS, size: 450 },
  { sdr: "SDR 5", niche: "Water Damage Restoration", regions: ALL_REGIONS, size: DEFAULT_SDR_BATCH_SIZE },
];

/**
 * The stored roster, or null when there is none / it fails validation. Null on
 * BOTH so the caller falls back to the defaults either way: a roster that no
 * longer parses (a niche renamed, a region removed) must not half-load.
 */
export function parseAssignments(raw: unknown): SdrAssignment[] | null {
  if (raw === null || raw === undefined) return null;
  const res = sdrAssignmentsSchema.safeParse(raw);
  return res.success ? res.data : null;
}

/** "Roofing · East", "Pest Control · All regions". */
export function assignmentLabel(a: Pick<SdrAssignment, "niche" | "regions">): string {
  const all = REGIONS.every((r) => a.regions.includes(r));
  return `${a.niche} · ${all ? "All regions" : a.regions.map((r) => REGION_LABEL[r]).join(", ")}`;
}

// ---------------------------------------------------------------------------
// Filenames
// ---------------------------------------------------------------------------

/** "Water Damage Restoration" → "water-damage-restoration". Lowercase ASCII
 *  letters and digits joined by single hyphens; anything else is a hyphen. */
export function slug(s: string): string {
  return s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** sdr-maria-pest-control-2026-09-14.csv */
export function sdrFilename(sdr: string, niche: string, dateKey: string): string {
  const safe = /^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? dateKey : "undated";
  return `sdr-${slug(sdr) || "setter"}-${slug(niche)}-${safe}.csv`;
}

/** The archive the five files come down in. */
export function batchZipName(dateKey: string): string {
  const safe = /^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? dateKey : "undated";
  return `sdr-batches-${safe}.zip`;
}

// ---------------------------------------------------------------------------
// The pick — which pool rows one roster line gets
// ---------------------------------------------------------------------------

/** The slice of a pool row the pick needs. Structural, so the route hands it
 *  Prisma rows and the verifier hands it literals. */
export interface PoolPick {
  id: string;
  metro: string;
  phone: string;
  rating: number | null;
  reviewCount: number | null;
  name: string;
}

/**
 * The rows one roster line takes from its niche's unclaimed pool, in the order
 * they go into the file. Pure and deterministic: same pool, same line, same
 * answer.
 *
 *   1. only its regions — a metro outside the line's regions is not offered
 *   2. only rows with a dialable phone (normalizePhone), since a row the CSV
 *      builder would skip must not be claimed, and only rows at or over the
 *      review floor (isCallableProspect) — a setter file is a call list too
 *   3. ordered EAST → WEST, then biggest market first, then established
 *      businesses first (compareProspects: most reviews, then rating — the
 *      same order the daily generator ranks by), then by name so ties cannot
 *      reorder between runs
 *   4. capped at the line's weekly size
 *
 * East first because a setter works a file top to bottom starting in the
 * morning, and 9am Eastern is a legal, answerable hour in New York while it is
 * 6am in Los Angeles. The order of the file is the only lever this software has
 * over WHEN a setter dials a given city.
 */
export function pickForAssignment<T extends PoolPick>(pool: readonly T[], a: SdrAssignment): T[] {
  const want = new Set<Region>(a.regions);
  const keyed = pool
    .map((row) => ({ row, region: regionOfMetro(row.metro) }))
    .filter(
      (x): x is { row: T; region: Region } =>
        x.region !== null &&
        want.has(x.region) &&
        normalizePhone(x.row.phone) !== null &&
        isCallableProspect(x.row.reviewCount)
    )
    .map(({ row, region }) => ({
      row,
      region: regionOrder(region),
      band: METRO_SIZE[row.metro] ?? 3,
    }));
  keyed.sort(
    (x, y) =>
      x.region - y.region ||
      x.band - y.band ||
      compareProspects(
        { reviews: x.row.reviewCount, rating: x.row.rating },
        { reviews: y.row.reviewCount, rating: y.row.rating }
      ) ||
      x.row.name.localeCompare(y.row.name) ||
      x.row.id.localeCompare(y.row.id)
  );
  return keyed.slice(0, a.size).map((x) => x.row);
}
