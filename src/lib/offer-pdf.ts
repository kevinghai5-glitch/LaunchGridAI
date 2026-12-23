// The offer document as a PDF: what "Download" on the offer page hands over.
//
// It says what the page says, in the same order, the same colours and the same
// layout, on one Letter sheet: the black band with the logo in its gold seal,
// the figure, the price inside its black and gold lines with the two buttons
// as real links, the three columns, and the sign-off with the signature. It is
// written here by hand rather than with a PDF library: it is one page, and it
// uses faces every PDF reader already has, so nothing is embedded but the logo
// and the signature. The words are Helvetica. The page's carved capitals are
// not a face a reader has, so those lines are set the way that face sets them,
// in Times Bold: all capitals, with a small letter drawn smaller.
//
// Server only. Nothing in it is generated or worked out: every figure is the
// offer's own, the same object the page renders.

import { deflateSync, inflateSync } from "zlib";
// The same mark the calculator carries inline. It is a mask: only its shape is
// used, drawn in black inside the seal, the way the page draws it.
import { MARK } from "@/app/(present)/library/[id]/calculator/mark";
import { FOUNDER } from "./constants";
import { money } from "./leak-calculator";
import { SIGNATURE } from "./offer-signature";
import type { ClientOffer } from "./client-offer";

type Rgb = [number, number, number];
// The page's colours.
const INK: Rgb = [0x11, 0x11, 0x11];
const MUTED: Rgb = [0x5c, 0x5c, 0x5c];
const ACCENT: Rgb = [0x8c, 0x6f, 0x38];
const ACCENT_TEXT: Rgb = [0x7e, 0x62, 0x29];
const GOLD: Rgb = [0xc9, 0xa9, 0x61];
const GOLD_SOFT: Rgb = [0xe3, 0xd6, 0xb4];
const WHITE: Rgb = [0xff, 0xff, 0xff];

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 60;
const CONTENT_W = PAGE_W - 2 * MARGIN;
const CX = PAGE_W / 2;

// Advance widths of Helvetica and Helvetica-Bold, characters 32 to 126, in
// thousandths of the font size. Used to wrap a long line and to centre one.
const W_REGULAR = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const W_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
  611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];
// Times-Bold, the same range. The carved capitals are set in it.
const W_SERIF = [
  250, 333, 555, 500, 500, 1000, 833, 278, 333, 333, 500, 570, 250, 333, 250, 278,
  500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 333, 333, 570, 570, 570, 500,
  930, 722, 667, 722, 722, 667, 611, 778, 778, 389, 500, 778, 667, 944, 722, 778,
  611, 778, 722, 556, 667, 722, 722, 1000, 722, 722, 667, 333, 278, 333, 581, 500,
  333, 500, 556, 444, 556, 444, 333, 500, 556, 278, 333, 556, 278, 833, 556, 500,
  556, 556, 444, 389, 333, 556, 500, 722, 500, 500, 444, 394, 220, 394, 520,
];

// The characters Windows-1252 keeps outside Latin-1, which a name can carry:
// curly quotes, dashes, the ellipsis.
const CP1252: Record<string, number> = {
  "\u20ac": 0x80, "\u2026": 0x85, "\u2018": 0x91, "\u2019": 0x92, "\u201c": 0x93,
  "\u201d": 0x94, "\u2022": 0x95, "\u2013": 0x96, "\u2014": 0x97, "\u2122": 0x99,
};

/** One character as its Windows-1252 byte, or the nearest plain letter. */
function byteOf(ch: string): number {
  const code = ch.charCodeAt(0);
  if (code >= 0x20 && code <= 0x7e) return code;
  if (code >= 0xa0 && code <= 0xff) return code;
  if (CP1252[ch] !== undefined) return CP1252[ch];
  const plain = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const p = plain.charCodeAt(0);
  return plain.length === 1 && p >= 0x20 && p <= 0x7e ? p : 0x3f;
}

function bytesOf(text: string): number[] {
  return Array.from(text).map(byteOf);
}

/** Width of a line in points. An accented letter is as wide as its plain one. */
function widthOf(text: string, bold: boolean, size: number): number {
  const table = bold ? W_BOLD : W_REGULAR;
  let units = 0;
  for (const ch of Array.from(text)) {
    let b = byteOf(ch);
    // The centred dot between "Founder" and the number.
    if (b === 0xb7) {
      units += 278;
      continue;
    }
    if (b > 0x7e) {
      const plain = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "").charCodeAt(0);
      b = plain >= 0x20 && plain <= 0x7e ? plain : 0x6e;
    }
    units += table[b - 32] ?? 556;
  }
  return (units * size) / 1000;
}

function wrap(text: string, bold: boolean, size: number, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && widthOf(next, bold, size) > max) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** The same number of lines as `wrap`, but of even length: the narrowest
 *  measure that does not add a line, so a paragraph never ends on one word. */
function balance(text: string, bold: boolean, size: number, max: number): string[] {
  let best = wrap(text, bold, size, max);
  if (best.length < 2) return best;
  let low = max / best.length;
  let high = max;
  for (let i = 0; i < 12; i++) {
    const tryAt = (low + high) / 2;
    const lines = wrap(text, bold, size, tryAt);
    if (lines.length === best.length) {
      best = lines;
      high = tryAt;
    } else {
      low = tryAt;
    }
  }
  return best;
}

/** The size a single line is set at: `size`, or smaller if it would not fit. */
const fit = (text: string, bold: boolean, size: number, max: number): number =>
  Math.min(size, Math.floor((max / widthOf(text, bold, 1)) * 10) / 10);

/** How tall a small letter is drawn, against a capital, in the carved capitals. */
const SMALL_CAP = 0.8;

type Run = { text: string; size: number };

/** A line as the page's display face sets it. That face has no lower case: a
 *  small letter is a capital, drawn smaller. A capital, a figure and "$" are
 *  full height; a space or a mark keeps the height of what it follows. */
function carvedRuns(text: string, size: number): Run[] {
  const runs: Run[] = [];
  let current = size;
  for (const ch of Array.from(text)) {
    const upper = ch.toUpperCase();
    if (upper !== ch) current = size * SMALL_CAP;
    else if (ch.toLowerCase() !== ch || /[0-9$]/.test(ch)) current = size;
    const last = runs[runs.length - 1];
    if (last && last.size === current) last.text += upper;
    else runs.push({ text: upper, size: current });
  }
  return runs;
}

/** Width of a run of Times-Bold in points. */
function serifWidth(text: string, size: number): number {
  let units = 0;
  for (const ch of Array.from(text)) {
    let b = byteOf(ch);
    if (b > 0x7e) {
      const plain = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "").charCodeAt(0);
      b = plain >= 0x20 && plain <= 0x7e ? plain : 0x4e;
    }
    units += W_SERIF[b - 32] ?? 500;
  }
  return (units * size) / 1000;
}

/** Width of a whole line in the carved capitals. */
const carvedWidth = (text: string, size: number): number =>
  carvedRuns(text, size).reduce((sum, run) => sum + serifWidth(run.text, run.size), 0);

/** The size a line of carved capitals is set at: `size`, or smaller to fit. */
const carvedFit = (text: string, size: number, max: number): number =>
  Math.min(size, Math.floor((max / carvedWidth(text, 1)) * 10) / 10);

const hex = (bytes: number[]): string => bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
const num = (n: number): string => String(Math.round(n * 100) / 100);
const rgb = (c: Rgb): string => c.map((v) => num(v / 255)).join(" ");

type Shape = { width: number; height: number; alpha: Buffer };
const shapes = new Map<string, Shape | null>();

/** A picture's shape: the alpha channel of an inline PNG, or null if it cannot
 *  be read (the document then goes without it). */
function shapeOf(dataUrl: string): Shape | null {
  const cached = shapes.get(dataUrl);
  if (cached !== undefined) return cached;
  let shape: Shape | null = null;
  try {
    const png = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
    let pos = 8;
    let width = 0;
    let height = 0;
    let readable = true;
    const idat: Buffer[] = [];
    while (pos + 8 <= png.length) {
      const len = png.readUInt32BE(pos);
      const type = png.toString("latin1", pos + 4, pos + 8);
      const data = png.subarray(pos + 8, pos + 8 + len);
      if (type === "IHDR") {
        width = data.readUInt32BE(0);
        height = data.readUInt32BE(4);
        // 8-bit RGBA, not interlaced: the only form this reads.
        if (data[8] !== 8 || data[9] !== 6 || data[12] !== 0) readable = false;
      } else if (type === "IDAT") {
        idat.push(Buffer.from(data));
      } else if (type === "IEND") {
        break;
      }
      pos += 12 + len;
    }
    if (readable && width > 0 && height > 0) {
      const raw = inflateSync(Buffer.concat(idat));
      const stride = width * 4;
      const alpha = Buffer.alloc(width * height);
      let prev = Buffer.alloc(stride);
      for (let y = 0; y < height; y++) {
        const start = y * (stride + 1);
        const filter = raw[start];
        const line = Buffer.from(raw.subarray(start + 1, start + 1 + stride));
        for (let i = 0; i < stride; i++) {
          const a = i >= 4 ? line[i - 4] : 0;
          const b = prev[i];
          const c = i >= 4 ? prev[i - 4] : 0;
          let add = 0;
          if (filter === 1) add = a;
          else if (filter === 2) add = b;
          else if (filter === 3) add = (a + b) >> 1;
          else if (filter === 4) {
            const p = a + b - c;
            const pa = Math.abs(p - a);
            const pb = Math.abs(p - b);
            const pc = Math.abs(p - c);
            add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
          }
          line[i] = (line[i] + add) & 255;
        }
        for (let x = 0; x < width; x++) alpha[y * width + x] = line[x * 4 + 3];
        prev = line;
      }
      shape = { width, height, alpha };
    }
  } catch {
    shape = null;
  }
  shapes.set(dataUrl, shape);
  return shape;
}

// What they get, in the page's words.
const COLUMNS = [
  { title: "We build it for you", body: "Set up and tested before it's switched on, in about two weeks." },
  { title: "We show you around", body: "One call together. You also get a mobile app and a CRM to see every lead." },
  { title: "We look after it", body: "We watch it, fix it, and send you a report every month." },
];

export function offerPdf(offer: ClientOffer, opts: { answersUrl?: string } = {}): Buffer {
  const ops: string[] = [];
  const links: { rect: number[]; href: string }[] = [];
  const mark = shapeOf(MARK);
  const sign = shapeOf(SIGNATURE);
  const first = offer.business.ownerFirstName;
  // `y` is how far down the sheet the next thing starts; PDF counts up from the
  // bottom, so every coordinate goes through `up`.
  let y = 0;
  const up = (fromTop: number) => PAGE_H - fromTop;

  /** One run of Helvetica. `track` is the space added after each letter. */
  const put = (text: string, x: number, baseline: number, size: number, bold: boolean, color: Rgb, track = 0) => {
    ops.push(
      `BT /${bold ? "F2" : "F1"} ${num(size)} Tf ${rgb(color)} rg ${track ? `${num(track)} Tc ` : ""}${num(x)} ${num(up(baseline))} Td ` +
        `<${hex(bytesOf(text))}> Tj${track ? " 0 Tc" : ""} ET`
    );
  };
  /** One line, centred on `cx`, in a row `lineHeight` tall that starts at `y`. */
  const mid = (text: string, size: number, lineHeight: number, bold: boolean, color: Rgb, cx = CX) => {
    put(text, cx - widthOf(text, bold, size) / 2, y + lineHeight / 2 + size * 0.35, size, bold, color);
    y += lineHeight;
  };
  /** A centred paragraph, wrapped to `max` in lines of even length. */
  const lines = (text: string, size: number, lineHeight: number, bold: boolean, color: Rgb, max = CONTENT_W, cx = CX) => {
    for (const line of balance(text, bold, size, max)) mid(line, size, lineHeight, bold, color, cx);
  };
  /** One line in the carved capitals, centred on `cx`. The first run is written
   *  with Tj and the rest of the line with TJ, so a reader of the file can tell
   *  where a line starts. */
  const carved = (text: string, size: number, lineHeight: number, color: Rgb, cx = CX) => {
    const runs = carvedRuns(text, size);
    const baseline = y + lineHeight / 2 + size * 0.34;
    ops.push(
      `BT ${rgb(color)} rg ${num(cx - carvedWidth(text, size) / 2)} ${num(up(baseline))} Td ` +
        runs
          .map((run, i) => `/F3 ${num(run.size)} Tf ${i === 0 ? `<${hex(bytesOf(run.text))}> Tj` : `[<${hex(bytesOf(run.text))}>] TJ`}`)
          .join(" ") +
        " ET"
    );
    y += lineHeight;
  };
  /** Capitals with space between the letters, centred. Returns the width. */
  const spaced = (text: string, size: number, lineHeight: number, color: Rgb, track: number): number => {
    const caps = text.toUpperCase();
    const w = widthOf(caps, true, size) + track * (Array.from(caps).length - 1);
    put(caps, CX - w / 2, y + lineHeight / 2 + size * 0.36, size, true, color, track);
    y += lineHeight;
    return w;
  };
  const stroke = (color: Rgb, width: number, path: string) => ops.push(`${rgb(color)} RG ${num(width)} w ${path} S`);
  const box = (x: number, top: number, w: number, h: number) => `${num(x)} ${num(up(top + h))} ${num(w)} ${num(h)} re`;
  const across = (x: number, top: number, w: number) => `${num(x)} ${num(up(top))} m ${num(x + w)} ${num(up(top))} l`;
  /** A circle, as four curves. */
  const circle = (cx: number, top: number, r: number): string => {
    const k = r * 0.5523;
    const at = (dx: number, dy: number) => `${num(cx + dx)} ${num(up(top) + dy)}`;
    return (
      `${at(r, 0)} m ${at(r, k)} ${at(k, r)} ${at(0, r)} c ${at(-k, r)} ${at(-r, k)} ${at(-r, 0)} c ` +
      `${at(-r, -k)} ${at(-k, -r)} ${at(0, -r)} c ${at(k, -r)} ${at(r, -k)} ${at(r, 0)} c h`
    );
  };
  /** A small gold label in spaced capitals, with a short gold line each side. */
  const label = (text: string) => {
    const top = y;
    const w = spaced(text, 8.5, 14, ACCENT_TEXT, 1.5);
    for (const side of [-1, 1]) {
      const from = CX + side * (w / 2 + 10);
      stroke(GOLD, 0.75, `${num(from)} ${num(up(top + 7))} m ${num(from + side * 31)} ${num(up(top + 7))} l`);
    }
  };

  // 1 · The header: a black band straight into the white (no line between
  //     them), the logo in a gold seal on the band's edge, the name, the
  //     welcome, then a gold line.
  const BAND_H = 40;
  const SEAL_R = 30;
  ops.push(`${rgb(INK)} rg ${box(0, 0, PAGE_W, BAND_H)} f`);
  ops.push(`${rgb(WHITE)} rg ${rgb(GOLD)} RG 0.75 w ${circle(CX, BAND_H, SEAL_R)} B`);
  stroke(GOLD, 0.75, circle(CX, BAND_H, SEAL_R - 3.5));
  if (mark) {
    const MARK_W = 25;
    const markH = (MARK_W * mark.height) / mark.width;
    ops.push(`q ${num(MARK_W)} 0 0 ${num(markH)} ${num(CX - MARK_W / 2)} ${num(up(BAND_H + markH / 2))} cm /Im1 Do Q`);
  }
  y = BAND_H + SEAL_R + 7;
  spaced("ReclaimedHQ", 8.5, 12, INK, 2.7);
  y += 4;
  const welcome = first ? `Welcome, ${first}.` : "Welcome.";
  carved(welcome, carvedFit(welcome, 29, PAGE_W - 96), 34, INK);
  y += 12;
  stroke(GOLD, 0.75, across(MARGIN, y, CONTENT_W));
  y += 16;

  // 2 · What they are losing a month. Left out when the scan priced nothing.
  const hasLoss = offer.priced && !offer.allClean && offer.totalHigh > 0;
  if (hasLoss) {
    label("Right now, you're losing about");
    y += 4;
    const loss =
      offer.totalLow !== offer.totalHigh
        ? `${money(offer.totalLow)} to ${money(offer.totalHigh)} a month`
        : `${money(offer.totalLow)} a month`;
    carved(loss, carvedFit(loss, 27, CONTENT_W), 32, INK);
    y += 3;
    lines("Our estimate, from the numbers you gave us.", 10, 14, false, MUTED);
    // The page's small button, as a link to the same second document. A file
    // has no page to be relative to, so it is only there with a full address.
    if (opts.answersUrl) {
      y += 8;
      const more = "See your answers";
      const w = widthOf(more, true, 9.5) + 22;
      const top = y;
      stroke(GOLD, 0.75, box(CX - w / 2, top, w, 20));
      mid(more, 9.5, 20, true, ACCENT_TEXT);
      links.push({ rect: [CX - w / 2, up(top + 20), CX + w / 2, up(top)], href: opts.answersUrl });
    }
    y += 16;
  }

  // 3 · What it costs, inside a black line with a gold line inside it.
  //     Founding and standard are different blocks: in founding mode the
  //     standard figures are never written.
  const frameTop = y;
  const INSET = 4.5;
  const INNER_W = CONTENT_W - 2 * (INSET + 31);
  y += INSET + 16;
  label("We fix it for");
  y += 2;
  if (offer.mode === "standard") {
    carved(money(offer.setupFeeCad), 52, 52, INK);
    y += 5;
    lines(`One payment, then ${money(offer.monthlyRetainerCad)} a month once it's switched on.`, 13.5, 19, true, INK, INNER_W);
  } else {
    carved(money(offer.foundingFeeCad), 52, 52, INK);
    y += 5;
    lines("One payment. No monthly fee.", 13.5, 19, true, INK, INNER_W);
    lines("Not happy in the first 60 days of using it? You get every dollar back.", 11, 17, false, INK, INNER_W);
  }

  // The two buttons, the same two and the same rule as the page: only a link
  // that is set, and the "1." and "2." only when there are two.
  const buttons = [offer.agreement, offer.payment].filter((l): l is NonNullable<typeof l> => Boolean(l));
  if (buttons.length > 0) {
    y += 14;
    const both = buttons.length === 2;
    const GAP = 10;
    const BUTTON_H = 34;
    const width = both ? (INNER_W - GAP) / 2 : INNER_W;
    const left = CX - INNER_W / 2;
    const top = y;
    buttons.forEach((link, i) => {
      const bx = left + i * (width + GAP);
      const second = both && i === 1;
      const text = both ? `${i + 1}. ${link.label}` : link.label;
      if (second) stroke(ACCENT, 1.5, box(bx + 0.75, top + 0.75, width - 1.5, BUTTON_H - 1.5));
      else ops.push(`${rgb(ACCENT)} rg ${box(bx, top, width, BUTTON_H)} f`);
      y = top;
      mid(text, 11.7, BUTTON_H, true, second ? ACCENT_TEXT : WHITE, bx + width / 2);
      links.push({ rect: [bx, up(top + BUTTON_H), bx + width, up(top)], href: link.href });
    });
  }
  y += 12;
  lines("After you pay, we email you one page that lists everything we're building for you.", 10, 14, false, MUTED, INNER_W);
  y += 16 + INSET;
  stroke(INK, 1.5, box(MARGIN, frameTop, CONTENT_W, y - frameTop));
  stroke(GOLD, 0.75, box(MARGIN + INSET, frameTop + INSET, CONTENT_W - 2 * INSET, y - frameTop - 2 * INSET));

  // 4 · What they get: three plain columns, a gold line between them.
  y += 24;
  const head = "You run your business. We take care of the rest.";
  carved(head, carvedFit(head, 15, CONTENT_W), 20, INK);
  y += 14;
  const colW = CONTENT_W / 3;
  const colTop = y;
  let colBottom = y;
  COLUMNS.forEach((col, i) => {
    const cx = MARGIN + colW * (i + 0.5);
    y = colTop;
    carved(col.title, carvedFit(col.title, 10.7, colW - 20), 15, INK, cx);
    y += 4;
    lines(col.body, 10.3, 14.5, false, MUTED, colW - 32, cx);
    colBottom = Math.max(colBottom, y);
  });
  for (const i of [1, 2]) {
    const lx = MARGIN + colW * i;
    stroke(GOLD_SOFT, 0.75, `${num(lx)} ${num(up(colTop - 2))} m ${num(lx)} ${num(up(colBottom + 3))} l`);
  }
  y = colBottom;

  // 5 · The sign-off: a gold line, two lines to the owner, the signature.
  y += 20;
  stroke(GOLD_SOFT, 0.75, across(MARGIN, y, CONTENT_W));
  y += 20;
  lines(first ? `It will be a pleasure looking after you, ${first}.` : "It will be a pleasure looking after you.", 12, 17, false, INK);
  lines("If you need anything, call or text me directly.", 12, 17, false, INK);
  if (sign) {
    y += 8;
    const SIGN_W = 120;
    const signH = (SIGN_W * sign.height) / sign.width;
    ops.push(`q ${num(SIGN_W)} 0 0 ${num(signH)} ${num(CX - SIGN_W / 2)} ${num(up(y + signH))} cm /Im2 Do Q`);
    y += signH + 8;
  } else {
    y += 10;
  }
  // Who signed, and the number, which dials and is underlined the way a number
  // you can tap is.
  const who = `, ${FOUNDER.title} \u00b7 `;
  const phoneW = widthOf(FOUNDER.phone, false, 10.3);
  const whoW = widthOf(FOUNDER.name, true, 10.3) + widthOf(who, false, 10.3) + phoneW;
  const base = y + 7 + 10.3 * 0.35;
  let wx = CX - whoW / 2;
  put(FOUNDER.name, wx, base, 10.3, true, INK);
  wx += widthOf(FOUNDER.name, true, 10.3);
  put(who, wx, base, 10.3, false, INK);
  wx += widthOf(who, false, 10.3);
  put(FOUNDER.phone, wx, base, 10.3, false, INK);
  stroke(INK, 0.5, across(wx, base + 2, phoneW));
  links.push({ rect: [wx - 2, up(y + 15), wx + phoneW + 2, up(y)], href: `tel:${FOUNDER.tel}` });

  // ── The file ──────────────────────────────────────────────────────────────
  const content = Buffer.from(ops.join("\n") + "\n", "latin1");
  const objects: Buffer[] = [];
  const add = (body: string | Buffer): number => {
    objects.push(typeof body === "string" ? Buffer.from(body, "latin1") : body);
    return objects.length;
  };
  const stream = (dict: string, data: Buffer): Buffer =>
    Buffer.concat([Buffer.from(`<< ${dict} /Length ${data.length} >>\nstream\n`, "latin1"), data, Buffer.from("\nendstream", "latin1")]);
  /** A shape, filled with one colour: the picture and its soft mask. */
  const picture = (shape: Shape, color: Rgb): number => {
    const size = `/Width ${shape.width} /Height ${shape.height} /BitsPerComponent 8 /Filter /FlateDecode`;
    const mask = add(stream(`/Type /XObject /Subtype /Image ${size} /ColorSpace /DeviceGray`, deflateSync(shape.alpha)));
    const fill = Buffer.alloc(shape.width * shape.height * 3);
    for (let i = 0; i < fill.length; i += 3) {
      fill[i] = color[0];
      fill[i + 1] = color[1];
      fill[i + 2] = color[2];
    }
    return add(stream(`/Type /XObject /Subtype /Image ${size} /ColorSpace /DeviceRGB /SMask ${mask} 0 R`, deflateSync(fill)));
  };

  // 1 catalog, 2 pages, 3 the page (written last, once everything it points at
  // has a number), 4 its content, then the three fonts, the pictures, the links,
  // the info.
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  add("");
  add(stream("", content));
  const regular = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const bold = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const serif = add("<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>");
  const pictures: string[] = [];
  if (mark) pictures.push(`/Im1 ${picture(mark, INK)} 0 R`);
  if (sign) pictures.push(`/Im2 ${picture(sign, INK)} 0 R`);
  const annots: number[] = [];
  for (const link of links) {
    // Anything outside plain ASCII is percent-encoded, so the address is safe to
    // write as bytes.
    const href = link.href.replace(/[^\x21-\x7e]/g, (c) => encodeURIComponent(c));
    annots.push(
      add(
        `<< /Type /Annot /Subtype /Link /Rect [${link.rect.map(num).join(" ")}] /Border [0 0 0] ` +
          `/A << /Type /Action /S /URI /URI <${hex(Array.from(Buffer.from(href, "latin1")))}> >> >>`
      )
    );
  }
  objects[2] = Buffer.from(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Contents 4 0 R ` +
      `/Resources << /Font << /F1 ${regular} 0 R /F2 ${bold} 0 R /F3 ${serif} 0 R >>${pictures.length ? ` /XObject << ${pictures.join(" ")} >>` : ""} >>` +
      `${annots.length ? ` /Annots [${annots.map((n) => `${n} 0 R`).join(" ")}]` : ""} >>`,
    "latin1"
  );
  // The title a reader shows in its tab: the business and us. No price in it,
  // for the same reason the page's link preview has none.
  const title = Buffer.from(`${offer.business.name} - ReclaimedHQ`, "utf16le").swap16();
  const info = add(`<< /Title <feff${title.toString("hex")}> /Producer <${hex(bytesOf("ReclaimedHQ"))}> >>`);

  const parts: Buffer[] = [Buffer.from("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n", "latin1")];
  const offsets: number[] = [];
  let at = parts[0].length;
  objects.forEach((body, i) => {
    offsets.push(at);
    const obj = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, "latin1"), body, Buffer.from("\nendobj\n", "latin1")]);
    parts.push(obj);
    at += obj.length;
  });
  const xref =
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("") +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${at}\n%%EOF\n`;
  parts.push(Buffer.from(xref, "latin1"));
  return Buffer.concat(parts);
}

/** The name the downloaded file gets: readable, and safe in a header. */
export function offerPdfFilename(businessName: string): { ascii: string; full: string } {
  const full = `${businessName.replace(/[\\/:*?"<>|\r\n]+/g, " ").replace(/\s+/g, " ").trim() || "Offer"} - ReclaimedHQ.pdf`;
  const ascii = full.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/\s+/g, " ").trim();
  return { ascii, full };
}
