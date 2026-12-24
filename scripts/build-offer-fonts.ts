// Builds src/lib/offer-fonts.ts: the two typefaces the offer page is set in,
// packed so the downloaded PDF (src/lib/offer-pdf.ts) can carry them inside
// itself and look like the page (owner, 2026-12-23, of the PDF in a face every
// reader already has: "should look the same as the link").
//
//   npx tsx scripts/build-offer-fonts.ts          writes the module
//   npx tsx scripts/build-offer-fonts.ts --check  fails if the module is out of date
//
// WHERE THE FACES COME FROM. The page loads Inter and Cinzel through next/font.
// A PDF needs the font files themselves, so they come from the @fontsource
// packages (dev dependencies, the same way the calculator file gets Plus Jakarta
// Sans): one static file per weight, already cut down to Latin. Both families
// are under the SIL Open Font License 1.1; the copyright lines and the licence
// are in licenses/.
//
// WHAT IS KEPT. A PDF reader draws with six tables and finds a letter through a
// seventh, so only those go in: cmap, glyf, head, hhea, hmtx, loca, maxp (plus
// OS/2, the name table, which carries the copyright line, and a post table
// with the glyph names taken out). Then every outline the offer
// can never print is emptied: the PDF writes one byte per letter, in
// Windows-1252, so only the letters that encoding has can ever be asked for.
// Glyph numbers do not move, which is why the cmap can be kept as it is.
//
// KERNING. A browser reads the font's GPOS table and closes up pairs such as
// "To" and "AV". A PDF reader does not: the file has to say how far to move.
// So the pairs are read out of GPOS here (the "kern" feature, for Latin) and
// kept as a list the PDF writer looks a pair up in. The alternates stay behind.
//
// The module holds each font already compressed, the way the PDF stores it, so
// nothing is packed at request time.

import { existsSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { deflateSync, inflateSync } from "zlib";

const ROOT = join(__dirname, "..");
const OUT = "src/lib/offer-fonts.ts";

/** The five faces the page uses, by the name the PDF writer asks for them. */
const FACES = [
  { key: "text", family: "inter", weight: 500, name: "Inter-Medium" },
  { key: "semi", family: "inter", weight: 600, name: "Inter-SemiBold" },
  { key: "bold", family: "inter", weight: 700, name: "Inter-Bold" },
  { key: "crest", family: "cinzel", weight: 600, name: "Cinzel-SemiBold" },
  { key: "crestBold", family: "cinzel", weight: 700, name: "Cinzel-Bold" },
] as const;

// Windows-1252, bytes 0x80 to 0x9F: the ones that are not their own code point.
const HIGH: Record<number, number> = {
  0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021,
  0x88: 0x02c6, 0x89: 0x2030, 0x8a: 0x0160, 0x8b: 0x2039, 0x8c: 0x0152, 0x8e: 0x017d, 0x91: 0x2018,
  0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014, 0x98: 0x02dc,
  0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a, 0x9c: 0x0153, 0x9e: 0x017e, 0x9f: 0x0178,
};
/** The character a byte stands for, 32 to 255, or null where the encoding has none. */
function codePointOf(byte: number): number | null {
  if (byte >= 0x20 && byte <= 0x7e) return byte;
  if (byte >= 0xa0 && byte <= 0xff) return byte;
  return HIGH[byte] ?? null;
}

/** A .woff file's tables, unpacked. */
function tablesOf(woff: Buffer): Map<string, Buffer> {
  if (woff.toString("latin1", 0, 4) !== "wOFF" || woff.readUInt32BE(4) !== 0x00010000) {
    throw new Error("not a TrueType .woff file");
  }
  const tables = new Map<string, Buffer>();
  for (let i = 0; i < woff.readUInt16BE(12); i++) {
    const at = 44 + 20 * i;
    const packed = woff.subarray(woff.readUInt32BE(at + 4), woff.readUInt32BE(at + 4) + woff.readUInt32BE(at + 8));
    tables.set(woff.toString("latin1", at, at + 4), packed.length < woff.readUInt32BE(at + 12) ? inflateSync(packed) : Buffer.from(packed));
  }
  return tables;
}

/** Character to glyph number, from the font's Windows Unicode table (format 4). */
function glyphFinder(cmap: Buffer): (codePoint: number) => number {
  let sub = -1;
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    if (cmap.readUInt16BE(4 + 8 * i) === 3 && cmap.readUInt16BE(6 + 8 * i) === 1) sub = cmap.readUInt32BE(8 + 8 * i);
  }
  if (sub < 0 || cmap.readUInt16BE(sub) !== 4) throw new Error("no Windows Unicode cmap in format 4");
  const segs = cmap.readUInt16BE(sub + 6) / 2;
  const ends = sub + 14;
  const starts = ends + 2 * segs + 2;
  const deltas = starts + 2 * segs;
  const ranges = deltas + 2 * segs;
  return (cp) => {
    for (let s = 0; s < segs; s++) {
      if (cp > cmap.readUInt16BE(ends + 2 * s)) continue;
      const start = cmap.readUInt16BE(starts + 2 * s);
      if (cp < start) return 0;
      const range = cmap.readUInt16BE(ranges + 2 * s);
      if (range === 0) return (cp + cmap.readUInt16BE(deltas + 2 * s)) & 0xffff;
      const glyph = cmap.readUInt16BE(ranges + 2 * s + range + 2 * (cp - start));
      return glyph === 0 ? 0 : (glyph + cmap.readUInt16BE(deltas + 2 * s)) & 0xffff;
    }
    return 0;
  };
}

/** Glyph to its place in a GPOS coverage table. */
function coverageOf(t: Buffer, at: number): Map<number, number> {
  const map = new Map<number, number>();
  const count = t.readUInt16BE(at + 2);
  if (t.readUInt16BE(at) === 1) {
    for (let i = 0; i < count; i++) map.set(t.readUInt16BE(at + 4 + 2 * i), i);
  } else {
    for (let i = 0; i < count; i++) {
      const start = t.readUInt16BE(at + 4 + 6 * i);
      const first = t.readUInt16BE(at + 8 + 6 * i);
      for (let g = start; g <= t.readUInt16BE(at + 6 + 6 * i); g++) map.set(g, first + g - start);
    }
  }
  return map;
}

/** Glyph to its class, from a GPOS class table. A glyph not in it is class 0. */
function classesOf(t: Buffer, at: number): Map<number, number> {
  const map = new Map<number, number>();
  if (t.readUInt16BE(at) === 1) {
    const start = t.readUInt16BE(at + 2);
    for (let i = 0; i < t.readUInt16BE(at + 4); i++) map.set(start + i, t.readUInt16BE(at + 6 + 2 * i));
  } else {
    for (let i = 0; i < t.readUInt16BE(at + 2); i++) {
      const cls = t.readUInt16BE(at + 8 + 6 * i);
      for (let g = t.readUInt16BE(at + 4 + 6 * i); g <= t.readUInt16BE(at + 6 + 6 * i); g++) map.set(g, cls);
    }
  }
  return map;
}

/** How many bytes a GPOS value record takes: two for every field its format names. */
function valueSize(format: number): number {
  let fields = 0;
  for (let bits = format; bits; bits >>= 1) fields += bits & 1;
  return 2 * fields;
}
/** The change to the advance in a value record, in font units. */
function xAdvance(t: Buffer, at: number, format: number): number {
  if (!(format & 0x0004)) return 0;
  return t.readInt16BE(at + (format & 0x0001 ? 2 : 0) + (format & 0x0002 ? 2 : 0));
}

/** What one pair table does to two glyphs: an amount in font units, or null
 *  when the table has nothing to say about them and the next one is asked. */
type PairTable = (left: number, right: number) => number | null;

function pairTable(t: Buffer, at: number): PairTable {
  const format = t.readUInt16BE(at);
  const coverage = coverageOf(t, at + t.readUInt16BE(at + 2));
  const format1 = t.readUInt16BE(at + 4);
  const record = valueSize(format1) + valueSize(t.readUInt16BE(at + 6));
  if (format === 1) {
    // Pairs listed one by one, under their first glyph.
    const sets = new Map<number, Map<number, number>>();
    const count = t.readUInt16BE(at + 8);
    Array.from(coverage).forEach(([glyph, index]) => {
      if (index >= count) return;
      const set = at + t.readUInt16BE(at + 10 + 2 * index);
      const pairs = new Map<number, number>();
      for (let i = 0; i < t.readUInt16BE(set); i++) {
        const rec = set + 2 + i * (2 + record);
        pairs.set(t.readUInt16BE(rec), xAdvance(t, rec + 2, format1));
      }
      sets.set(glyph, pairs);
    });
    return (left, right) => sets.get(left)?.get(right) ?? null;
  }
  if (format === 2) {
    // Pairs by class: every first glyph the table covers has an answer.
    const class1 = classesOf(t, at + t.readUInt16BE(at + 8));
    const class2 = classesOf(t, at + t.readUInt16BE(at + 10));
    const count1 = t.readUInt16BE(at + 12);
    const count2 = t.readUInt16BE(at + 14);
    return (left, right) => {
      if (!coverage.has(left)) return null;
      const c1 = class1.get(left) ?? 0;
      const c2 = class2.get(right) ?? 0;
      return c1 < count1 && c2 < count2 ? xAdvance(t, at + 16 + (c1 * count2 + c2) * record, format1) : 0;
    };
  }
  throw new Error(`pair table in a format this does not read: ${format}`);
}

/** The font's kerning for Latin text: one list of pair tables per lookup. Each
 *  lookup adds its own amount; inside one, the first table with an answer wins. */
function kernLookups(t: Buffer | undefined): PairTable[][] {
  if (!t) return [];
  const scripts = t.readUInt16BE(4);
  const features = t.readUInt16BE(6);
  const lookups = t.readUInt16BE(8);
  let script = -1;
  for (const want of ["latn", "DFLT"]) {
    for (let i = 0; i < t.readUInt16BE(scripts) && script < 0; i++) {
      const rec = scripts + 2 + 6 * i;
      if (t.toString("latin1", rec, rec + 4) === want) script = scripts + t.readUInt16BE(rec + 4);
    }
  }
  if (script < 0 || t.readUInt16BE(script) === 0) return [];
  const language = script + t.readUInt16BE(script);
  const wanted = new Set<number>();
  for (let i = 0; i < t.readUInt16BE(language + 4); i++) {
    const rec = features + 2 + 6 * t.readUInt16BE(language + 6 + 2 * i);
    if (t.toString("latin1", rec, rec + 4) !== "kern") continue;
    const feature = features + t.readUInt16BE(rec + 4);
    for (let j = 0; j < t.readUInt16BE(feature + 2); j++) wanted.add(t.readUInt16BE(feature + 4 + 2 * j));
  }
  const out: PairTable[][] = [];
  Array.from(wanted).sort((a, b) => a - b).forEach((index) => {
    const lookup = lookups + t.readUInt16BE(lookups + 2 + 2 * index);
    const type = t.readUInt16BE(lookup);
    const tables: PairTable[] = [];
    for (let k = 0; k < t.readUInt16BE(lookup + 4); k++) {
      let sub = lookup + t.readUInt16BE(lookup + 6 + 2 * k);
      let subType = type;
      // Type 9 only points on to the real table, further off than 64 KB.
      if (type === 9) {
        subType = t.readUInt16BE(sub + 2);
        sub += t.readUInt32BE(sub + 4);
      }
      if (subType === 2) tables.push(pairTable(t, sub));
    }
    if (tables.length > 0) out.push(tables);
  });
  return out;
}

const pad4 = (b: Buffer): Buffer => (b.length % 4 === 0 ? b : Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]));
function checksum(b: Buffer): number {
  const padded = pad4(b);
  let sum = 0;
  for (let i = 0; i < padded.length; i += 4) sum = (sum + padded.readUInt32BE(i)) >>> 0;
  return sum;
}

type Packed = {
  name: string;
  ascent: number;
  descent: number;
  capHeight: number;
  bbox: number[];
  stemV: number;
  widths: number[];
  pairs: number;
  kern: string;
  length1: number;
  flate: string;
};

function pack(face: (typeof FACES)[number]): Packed {
  const file = `node_modules/@fontsource/${face.family}/files/${face.family}-latin-${face.weight}-normal.woff`;
  if (!existsSync(join(ROOT, file))) throw new Error(`${file} is missing: run npm install`);
  const t = tablesOf(readFileSync(join(ROOT, file)));
  const need = (tag: string): Buffer => {
    const table = t.get(tag);
    if (!table) throw new Error(`${file} has no ${tag} table`);
    return table;
  };
  // One weight, fixed: a face that still varies cannot go into a PDF as it is.
  if (t.has("fvar")) throw new Error(`${file} is a variable font`);
  const head = Buffer.from(need("head"));
  const hhea = need("hhea");
  const hmtx = need("hmtx");
  const loca = need("loca");
  const glyf = need("glyf");
  const os2 = need("OS/2");
  const unitsPerEm = head.readUInt16BE(18);
  const glyphs = need("maxp").readUInt16BE(4);
  const long = head.readInt16BE(50) === 1;
  const offsetOf = (g: number): number => (long ? loca.readUInt32BE(4 * g) : loca.readUInt16BE(2 * g) * 2);
  const outline = (g: number): Buffer => glyf.subarray(offsetOf(g), offsetOf(g + 1));
  const metrics = hhea.readUInt16BE(34);
  const advance = (g: number): number => hmtx.readUInt16BE(4 * Math.min(g, metrics - 1));
  const glyphOf = glyphFinder(need("cmap"));
  const scale = (n: number): number => Math.round((n * 1000) / unitsPerEm);

  // The letters the PDF can ask for, and the glyphs they are drawn with. A
  // glyph built from other glyphs brings those along.
  const keep = new Set<number>([0]);
  const widths: number[] = [];
  const add = (g: number): void => {
    if (keep.has(g)) return;
    keep.add(g);
    const data = outline(g);
    if (data.length < 10 || data.readInt16BE(0) >= 0) return;
    let at = 10;
    for (;;) {
      const flags = data.readUInt16BE(at);
      add(data.readUInt16BE(at + 2));
      at += 4 + (flags & 0x0001 ? 4 : 2) + (flags & 0x0008 ? 2 : flags & 0x0040 ? 4 : flags & 0x0080 ? 8 : 0);
      if (!(flags & 0x0020)) break;
    }
  };
  const missing: string[] = [];
  const glyphs1252: number[] = [];
  for (let byte = 32; byte <= 255; byte++) {
    const cp = codePointOf(byte);
    const g = cp === null ? 0 : glyphOf(cp);
    if (cp !== null && g === 0 && cp >= 0x20 && cp <= 0x7e) missing.push(String.fromCharCode(cp));
    if (g !== 0) add(g);
    glyphs1252.push(g);
    widths.push(g === 0 ? 0 : scale(advance(g)));
  }
  if (missing.length > 0) throw new Error(`${file} has no glyph for: ${missing.join(" ")}`);

  // The space the face takes out (or adds) between two letters, for every pair
  // the PDF can print: first byte, second byte, the amount as a signed 16-bit
  // number in thousandths of the font size.
  const lookups = kernLookups(t.get("GPOS"));
  const kern: number[] = [];
  glyphs1252.forEach((left, i) => {
    if (left === 0) return;
    glyphs1252.forEach((right, j) => {
      if (right === 0) return;
      let units = 0;
      for (const tables of lookups) {
        for (const table of tables) {
          const amount = table(left, right);
          if (amount !== null) {
            units += amount;
            break;
          }
        }
      }
      const amount = scale(units);
      if (amount !== 0) kern.push(i + 32, j + 32, (amount >> 8) & 0xff, amount & 0xff);
    });
  });

  // The outlines again, with every glyph that is not kept emptied.
  const parts: Buffer[] = [];
  const newLoca = Buffer.alloc(4 * (glyphs + 1));
  let at = 0;
  for (let g = 0; g < glyphs; g++) {
    newLoca.writeUInt32BE(at, 4 * g);
    if (!keep.has(g)) continue;
    const data = pad4(Buffer.from(outline(g)));
    parts.push(data);
    at += data.length;
  }
  newLoca.writeUInt32BE(at, 4 * glyphs);
  head.writeInt16BE(1, 50);
  head.writeUInt32BE(0, 8);
  // A post table with no glyph names: the header alone, in its format 3.
  const post = Buffer.from(need("post").subarray(0, 32));
  post.writeUInt32BE(0x00030000, 0);

  const out: [string, Buffer][] = [
    ["OS/2", os2],
    ["cmap", need("cmap")],
    ["glyf", Buffer.concat(parts)],
    ["head", head],
    ["hhea", hhea],
    ["hmtx", hmtx],
    ["loca", newLoca],
    ["maxp", need("maxp")],
    ["name", need("name")],
    ["post", post],
  ];
  const n = out.length;
  const entry = 2 ** Math.floor(Math.log2(n));
  const header = Buffer.alloc(12 + 16 * n);
  header.writeUInt32BE(0x00010000, 0);
  header.writeUInt16BE(n, 4);
  header.writeUInt16BE(entry * 16, 6);
  header.writeUInt16BE(Math.log2(entry), 8);
  header.writeUInt16BE(n * 16 - entry * 16, 10);
  let offset = header.length;
  let headAt = 0;
  out.forEach(([tag, data], i) => {
    header.write(tag, 12 + 16 * i, "latin1");
    header.writeUInt32BE(checksum(data), 16 + 16 * i);
    header.writeUInt32BE(offset, 20 + 16 * i);
    header.writeUInt32BE(data.length, 24 + 16 * i);
    if (tag === "head") headAt = offset;
    offset += pad4(data).length;
  });
  const font = Buffer.concat([header, ...out.map(([, data]) => pad4(data))]);
  font.writeUInt32BE((0xb1b0afba - checksum(font)) >>> 0, headAt + 8);

  return {
    name: face.name,
    ascent: scale(hhea.readInt16BE(4)),
    descent: scale(hhea.readInt16BE(6)),
    capHeight: scale(os2.readInt16BE(88)),
    bbox: [36, 38, 40, 42].map((o) => scale(head.readInt16BE(o))),
    // The usual estimate of a stem's width from the weight; a reader only uses
    // it when it has to stand in for the font, which an embedded one never needs.
    stemV: Math.round(10 + (220 * (face.weight - 50)) / 900),
    widths,
    pairs: kern.length / 4,
    kern: deflateSync(Buffer.from(kern), { level: 9 }).toString("base64"),
    length1: font.length,
    flate: deflateSync(font, { level: 9 }).toString("base64"),
  };
}

function moduleText(): string {
  const lines: string[] = [
    "// GENERATED by scripts/build-offer-fonts.ts. Do not edit by hand: run",
    "// `npm run build:offer-fonts` (it explains what is in here and why).",
    "//",
    "// Inter and Cinzel, the offer page's two typefaces, packed for the PDF the",
    "// page downloads as. Both are under the SIL Open Font License 1.1:",
    "//   Inter   Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter)",
    "//   Cinzel  Copyright 2020 The Cinzel Project Authors (https://github.com/NDISCOVER/Cinzel)",
    "// The licence is in licenses/OFL-Inter.txt and licenses/OFL-Cinzel.txt.",
    "",
    "/** text, semi and bold are Inter 500, 600 and 700; crest and crestBold are Cinzel 600 and 700. */",
    'export type OfferFace = "text" | "semi" | "bold" | "crest" | "crestBold";',
    "",
    "export type OfferFont = {",
    "  /** The PostScript name the PDF gives the face. */",
    "  name: string;",
    "  /** Metrics, in thousandths of the font size. `descent` is below zero. */",
    "  ascent: number;",
    "  descent: number;",
    "  capHeight: number;",
    "  bbox: number[];",
    "  stemV: number;",
    "  /** Advance widths for Windows-1252 bytes 32 to 255, in thousandths of the font size. A letter the face lacks is 0. */",
    "  widths: number[];",
    "  /** Kerning: for each pair the face moves, its two bytes and then the amount as a signed",
    "   *  16-bit number, in thousandths of the font size. Deflated, in base64. */",
    "  kern: string;",
    "  /** The font file's size once unpacked, and the file itself, deflated, in base64. */",
    "  length1: number;",
    "  flate: string;",
    "};",
    "",
    "export const OFFER_FONTS: Record<OfferFace, OfferFont> = {",
  ];
  for (const face of FACES) {
    const p = pack(face);
    lines.push(
      `  ${face.key}: {`,
      `    name: ${JSON.stringify(p.name)},`,
      `    ascent: ${p.ascent},`,
      `    descent: ${p.descent},`,
      `    capHeight: ${p.capHeight},`,
      `    bbox: [${p.bbox.join(", ")}],`,
      `    stemV: ${p.stemV},`,
      `    widths: [${p.widths.join(",")}],`,
      `    kern: ${JSON.stringify(p.kern)},`,
      `    length1: ${p.length1},`,
      `    flate: ${JSON.stringify(p.flate)},`,
      "  },"
    );
  }
  lines.push("};", "");
  return lines.join("\n");
}

const text = moduleText();
if (process.argv.includes("--check")) {
  const current = existsSync(join(ROOT, OUT)) ? readFileSync(join(ROOT, OUT), "utf8") : "";
  if (current !== text) {
    console.error(`✗ ${OUT} is out of date. Run: npm run build:offer-fonts`);
    process.exit(1);
  }
  console.log(`✓ ${OUT} is up to date (${FACES.length} faces, ${Math.round(text.length / 1024)} KB)`);
} else {
  writeFileSync(join(ROOT, OUT), text);
  console.log(`wrote ${OUT} (${FACES.length} faces, ${Math.round(text.length / 1024)} KB)`);
}
