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
import { opportunityScore } from "@/lib/crm";
import { normalizePhone } from "@/lib/call-queue-csv";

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

/** The split as specified: roofing gets two people because it is the biggest
 *  pool. Names are placeholders — the operator types the real ones in. */
export const DEFAULT_SDR_ASSIGNMENTS: SdrAssignment[] = [
  { sdr: "SDR 1", niche: "Roofing", regions: ["east"], size: DEFAULT_SDR_BATCH_SIZE },
  { sdr: "SDR 2", niche: "Roofing", regions: ["central", "mountain", "pacific"], size: DEFAULT_SDR_BATCH_SIZE },
  { sdr: "SDR 3", niche: "Garage Door Repair", regions: ALL_REGIONS, size: DEFAULT_SDR_BATCH_SIZE },
  { sdr: "SDR 4", niche: "Pest Control", regions: ALL_REGIONS, size: DEFAULT_SDR_BATCH_SIZE },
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
  website: string | null;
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
 *      builder would skip must not be claimed
 *   3. ordered EAST → WEST, then biggest market first, then by need (the same
 *      opportunityScore the daily generator ranks by), then by name so ties
 *      cannot reorder between runs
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
        x.region !== null && want.has(x.region) && normalizePhone(x.row.phone) !== null
    )
    .map(({ row, region }) => ({
      row,
      region: regionOrder(region),
      band: METRO_SIZE[row.metro] ?? 3,
      score: opportunityScore(row.rating ?? 0, row.reviewCount ?? 0, Boolean(row.website)),
    }));
  keyed.sort(
    (x, y) =>
      x.region - y.region ||
      x.band - y.band ||
      y.score - x.score ||
      x.row.name.localeCompare(y.row.name) ||
      x.row.id.localeCompare(y.row.id)
  );
  return keyed.slice(0, a.size).map((x) => x.row);
}
