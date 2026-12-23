// The offer document as a PDF: what "Download" on the offer page hands over.
//
// It says what the page says, in the same order, the same colours and the same
// layout, on one Letter sheet: the dark banner, the figure, the price inside its
// double gold line with the two buttons as real links, the three columns, and
// the sign-off with the signature. It is written here by hand rather than with
// a PDF library: it is one page, and it uses the sans every PDF reader already
// has (Helvetica), so nothing is embedded but the logo and the signature.
//
// Server only. Nothing in it is generated or worked out: every figure is the
// offer's own, the same object the page renders.

import { deflateSync, inflateSync } from "zlib";
// The same mark the calculator carries inline. It is a mask: only its shape is
// used, drawn in white on the banner, the way the page draws it.
import { MARK } from "@/app/(present)/library/[id]/calculator/mark";
import { FOUNDER } from "./constants";
import { money } from "./leak-calculator";
import { SIGNATURE } from "./offer-signature";
import type { ClientOffer } from "./client-offer";

type Rgb = [number, number, number];
// The page's colours.
const INK: Rgb = [0x1a, 0x18, 0x14];
const MUTED: Rgb = [0x6b, 0x66, 0x59];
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

  const put = (text: string, x: number, baseline: number, size: number, bold: boolean, color: Rgb) => {
    ops.push(`BT /${bold ? "F2" : "F1"} ${num(size)} Tf ${rgb(color)} rg ${num(x)} ${num(up(baseline))} Td <${hex(bytesOf(text))}> Tj ET`);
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
  const stroke = (color: Rgb, width: number, path: string) => ops.push(`${rgb(color)} RG ${num(width)} w ${path} S`);
  const box = (x: number, top: number, w: number, h: number) => `${num(x)} ${num(up(top + h))} ${num(w)} ${num(h)} re`;

  // 1 · The banner: the logo in white, and the welcome. A gold line under it.
  const BANNER_H = 100;
  ops.push(`${rgb(INK)} rg ${box(0, 0, PAGE_W, BANNER_H)} f`);
  ops.push(`${rgb(GOLD)} rg ${box(0, BANNER_H, PAGE_W, 1.5)} f`);
  const BRAND = "ReclaimedHQ";
  const MARK_W = 19;
  const markH = mark ? (MARK_W * mark.height) / mark.width : 0;
  const brandW = (mark ? MARK_W + 6 : 0) + widthOf(BRAND, true, 11.5);
  let x = CX - brandW / 2;
  if (mark) {
    ops.push(`q ${num(MARK_W)} 0 0 ${num(markH)} ${num(x)} ${num(up(30 + markH / 2))} cm /Im1 Do Q`);
    x += MARK_W + 6;
  }
  put(BRAND, x, 30 + 11.5 * 0.35, 11.5, true, WHITE);
  const welcome = first ? `Welcome, ${first}.` : "Welcome.";
  y = 50;
  mid(welcome, fit(welcome, true, 30, PAGE_W - 96), 36, true, WHITE);
  y = BANNER_H + 1.5 + 24;

  // 2 · What they are losing a month. Left out when the scan priced nothing.
  const hasLoss = offer.priced && !offer.allClean && offer.totalHigh > 0;
  if (hasLoss) {
    lines("Right now, you're losing about", 13, 18, false, INK);
    y += 2;
    const loss =
      offer.totalLow !== offer.totalHigh
        ? `${money(offer.totalLow)} to ${money(offer.totalHigh)} a month`
        : `${money(offer.totalLow)} a month`;
    mid(loss, fit(loss, true, 28, CONTENT_W), 34, true, ACCENT);
    y += 3;
    lines("Our estimate, from the numbers you gave us.", 10, 14, false, MUTED);
    // The page's small button, as a link to the same second document. A file
    // has no page to be relative to, so it is only there with a full address.
    if (opts.answersUrl) {
      y += 7;
      const more = "See your answers";
      const w = widthOf(more, true, 9.5) + 18;
      const top = y;
      stroke(GOLD, 0.75, box(CX - w / 2, top, w, 18));
      mid(more, 9.5, 18, true, ACCENT_TEXT);
      links.push({ rect: [CX - w / 2, up(top + 18), CX + w / 2, up(top)], href: opts.answersUrl });
    }
    y += 20;
  }

  // 3 · What it costs, inside a double gold line. Founding and standard are
  //     different blocks: in founding mode the standard figures are never
  //     written.
  const frameTop = y;
  const INSET = 5;
  const INNER_W = CONTENT_W - 2 * (INSET + 30);
  y += INSET + 20;
  lines("We fix it for", 13, 18, false, INK);
  if (offer.mode === "standard") {
    mid(money(offer.setupFeeCad), 46, 52, true, INK);
    y += 4;
    lines(`One payment, then ${money(offer.monthlyRetainerCad)} a month once it's switched on.`, 13, 19, true, INK, INNER_W);
  } else {
    mid(money(offer.foundingFeeCad), 46, 52, true, INK);
    y += 4;
    lines("One payment. No monthly fee.", 13, 19, true, INK, INNER_W);
    lines("Not happy in the first 60 days of using it? You get every dollar back.", 12, 18, false, ACCENT_TEXT, INNER_W);
  }

  // The two buttons, the same two and the same rule as the page: only a link
  // that is set, and the "1." and "2." only when there are two.
  const buttons = [offer.agreement, offer.payment].filter((l): l is NonNullable<typeof l> => Boolean(l));
  if (buttons.length > 0) {
    y += 14;
    const both = buttons.length === 2;
    const GAP = 12;
    const BUTTON_H = 34;
    const width = both ? (INNER_W - GAP) / 2 : INNER_W;
    const left = CX - INNER_W / 2;
    const top = y;
    buttons.forEach((link, i) => {
      const bx = left + i * (width + GAP);
      const second = both && i === 1;
      const label = both ? `${i + 1}. ${link.label}` : link.label;
      if (second) stroke(ACCENT, 1, box(bx + 0.5, top + 0.5, width - 1, BUTTON_H - 1));
      else ops.push(`${rgb(ACCENT)} rg ${box(bx, top, width, BUTTON_H)} f`);
      y = top;
      mid(label, 11.5, BUTTON_H, true, second ? ACCENT_TEXT : WHITE, bx + width / 2);
      links.push({ rect: [bx, up(top + BUTTON_H), bx + width, up(top)], href: link.href });
    });
  }
  y += 12;
  lines("After you pay, we email you one page that lists everything we're building for you.", 10, 14, false, MUTED, INNER_W);
  y += 18 + INSET;
  stroke(GOLD, 0.75, box(MARGIN, frameTop, CONTENT_W, y - frameTop));
  stroke(GOLD_SOFT, 0.75, box(MARGIN + INSET, frameTop + INSET, CONTENT_W - 2 * INSET, y - frameTop - 2 * INSET));

  // 4 · What they get: three plain columns, a gold line between them.
  y += 30;
  const head = "You run your business. We take care of the rest.";
  mid(head, fit(head, true, 19, CONTENT_W), 25, true, INK);
  y += 16;
  const colW = CONTENT_W / 3;
  const colTop = y;
  let colBottom = y;
  COLUMNS.forEach((col, i) => {
    const cx = MARGIN + colW * (i + 0.5);
    y = colTop;
    lines(col.title, 12, 16, true, INK, colW - 20, cx);
    y += 3;
    lines(col.body, 10.5, 14.5, false, MUTED, colW - 30, cx);
    colBottom = Math.max(colBottom, y);
  });
  for (const i of [1, 2]) {
    const lx = MARGIN + colW * i;
    stroke(GOLD_SOFT, 0.75, `${num(lx)} ${num(up(colTop - 2))} m ${num(lx)} ${num(up(colBottom + 3))} l`);
  }
  y = colBottom;

  // 5 · The sign-off: a gold line, two lines to the owner, the signature.
  y += 24;
  stroke(GOLD_SOFT, 0.75, `${num(MARGIN)} ${num(up(y))} m ${num(MARGIN + CONTENT_W)} ${num(up(y))} l`);
  y += 24;
  lines(first ? `It will be a pleasure looking after you, ${first}.` : "It will be a pleasure looking after you.", 13, 18, false, INK);
  lines("If you need anything, call or text me directly.", 13, 18, false, INK);
  if (sign) {
    y += 8;
    const SIGN_W = 150;
    const signH = (SIGN_W * sign.height) / sign.width;
    ops.push(`q ${num(SIGN_W)} 0 0 ${num(signH)} ${num(CX - SIGN_W / 2)} ${num(up(y + signH))} cm /Im2 Do Q`);
    y += signH + 8;
  } else {
    y += 10;
  }
  // Who signed, and the number, which dials.
  const who = `, ${FOUNDER.title} \u00b7 `;
  const whoW = widthOf(FOUNDER.name, true, 10.5) + widthOf(who, false, 10.5) + widthOf(FOUNDER.phone, false, 10.5);
  const base = y + 7 + 10.5 * 0.35;
  let wx = CX - whoW / 2;
  put(FOUNDER.name, wx, base, 10.5, true, INK);
  wx += widthOf(FOUNDER.name, true, 10.5);
  put(who, wx, base, 10.5, false, MUTED);
  wx += widthOf(who, false, 10.5);
  put(FOUNDER.phone, wx, base, 10.5, false, MUTED);
  links.push({ rect: [wx - 2, up(y + 14), wx + widthOf(FOUNDER.phone, false, 10.5) + 2, up(y)], href: `tel:${FOUNDER.tel}` });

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
  // has a number), 4 its content, then the fonts, the pictures, the links, the
  // info.
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  add("");
  add(stream("", content));
  const regular = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const bold = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const pictures: string[] = [];
  if (mark) pictures.push(`/Im1 ${picture(mark, WHITE)} 0 R`);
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
      `/Resources << /Font << /F1 ${regular} 0 R /F2 ${bold} 0 R >>${pictures.length ? ` /XObject << ${pictures.join(" ")} >>` : ""} >>` +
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
