import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// ReclaimedHQ prices in CAD only ($6,500 one-time, $1,000/month), so a USD
// format here was mislabelling every proposal figure on screen. One convention
// across the whole product — the marker goes BEFORE the number, "CAD $1,000" —
// matching leak-narrative.ts's cad() so a report and a proposal read the same.
// Intl's own "CAD" style renders "CA$1,000", which is neither convention, so we
// format the number and prefix the marker ourselves.
export function formatCurrency(amount: number): string {
  const n = new Intl.NumberFormat("en-CA", {
    style: "decimal",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
  return `CAD $${n}`;
}

export function formatDate(date: Date | string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(date));
}

export function truncate(str: string, length: number): string {
  if (str.length <= length) return str;
  return str.slice(0, length) + "…";
}

export function slugify(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

// A province or state followed by its postal code — "ON M5V 1K4", "TX 75201".
const REGION_AND_POSTAL = /^[A-Z]{2}(?:\s+[A-Z0-9][A-Z0-9 -]*)?$/;

/** The city out of a Google formatted address: the segment before the
 *  "ON M5V 1K4" / "TX 75201" one. "123 King St W, Toronto, ON M5V 1K4, Canada"
 *  → "Toronto". Null when the address does not have that shape.
 *
 *  Both manual-add paths took `split(",").slice(-2, -1)` — the second-last
 *  segment — which is the province and postal code, not the city, so every
 *  business added by hand was filed under "ON M5V 1K4" and printed that way in
 *  the header of its client offer. */
export function cityFromAddress(address: string | null | undefined): string | null {
  const parts = (address ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  const i = parts.findIndex((p) => REGION_AND_POSTAL.test(p));
  return i > 0 ? parts[i - 1] : null;
}

/** A city fit for a client to read. A stored city that is really a province and
 *  postal code (see cityFromAddress) is read back out of the address instead,
 *  and dropped if the address cannot supply one — a blank is better than a
 *  postal code where a city should be. */
export function displayCity(city: string | null | undefined, address: string | null | undefined): string | null {
  const c = (city ?? "").trim();
  if (c && !REGION_AND_POSTAL.test(c)) return c;
  return cityFromAddress(address);
}
