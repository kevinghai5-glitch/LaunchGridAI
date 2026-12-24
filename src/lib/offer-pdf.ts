// The offer document as a PDF: what "Download" on the offer page hands over.
//
// It says what the page says, in the same order, the same colours, the same
// layout and the same two typefaces, on one Letter sheet: the black band with
// the logo in its gold seal, the figure, the price inside its black and gold
// lines with the two buttons as real links, the three columns, and the
// sign-off with the signature. It is written here by hand rather than with a
// PDF library: it is one page.
//
// THE TYPE. The page is set in Inter and Cinzel. Neither is a face a PDF
// reader has of its own, and the owner's ruling on a download set in the ones
// it does have was plain (2026-12-23: "should look the same as the link"). So
// the file carries both, cut down to the letters it can print:
// scripts/build-offer-fonts.ts packs them into ./offer-fonts. Cinzel has no
// lower case (a small letter is a smaller capital), so its lines are written
// the way the page writes them and come out as the page's carved capitals. A
// PDF reader does not kern, so the space each face takes out between two
// letters is written into the line.
//
// Server only. Nothing in it is generated or worked out: every figure is the
// offer's own, the same object the page renders.

import { deflateSync, inflateSync } from "zlib";
// The same mark the calculator carries inline. It is a mask: only its shape is
// used, drawn in black inside the seal, the way the page draws it.
import { MARK } from "@/app/(present)/library/[id]/calculator/mark";
import { FOUNDER } from "./constants";
import { money } from "./leak-calculator";
import { OFFER_FONTS, type OfferFace } from "./offer-fonts";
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

// The page's faces, in the order the file numbers them, /F1 to /F5: Inter at
// the three weights the page uses, then Cinzel at its two.
const FACES: OfferFace[] = ["text", "semi", "bold", "crest", "crestBold"];
const fontOf = (face: OfferFace): string => `F${FACES.indexOf(face) + 1}`;

/** Bytes 32 to 255: whether every face has a letter for it. */
const DRAWN: boolean[] = OFFER_FONTS.text.widths.map((_, i) => FACES.every((face) => OFFER_FONTS[face].widths[i] > 0));

const kerning = new Map<OfferFace, Map<number, number>>();
/** The space a face takes out between two letters, in thousandths of the font
 *  size, looked up by `first byte * 256 + second byte`. */
function kernOf(face: OfferFace): Map<number, number> {
  let pairs = kerning.get(face);
  if (!pairs) {
    pairs = new Map<number, number>();
    const raw = inflateSync(Buffer.from(OFFER_FONTS[face].kern, "base64"));
    for (let i = 0; i + 4 <= raw.length; i += 4) pairs.set(raw[i] * 256 + raw[i + 1], raw.readInt16BE(i + 2));
    kerning.set(face, pairs);
  }
  return pairs;
}

// The characters Windows-1252 keeps outside Latin-1, which a name can carry:
// curly quotes, dashes, the ellipsis.
const CP1252: Record<string, number> = {
  "\u20ac": 0x80, "\u2026": 0x85, "\u0152": 0x8c, "\u2018": 0x91, "\u2019": 0x92, "\u201c": 0x93,
  "\u201d": 0x94, "\u2022": 0x95, "\u2013": 0x96, "\u2014": 0x97, "\u2122": 0x99, "\u0153": 0x9c,
};

/** One character as its Windows-1252 byte. A letter the faces cannot draw
 *  becomes the nearest plain one. */
function byteOf(ch: string): number {
  const code = ch.charCodeAt(0);
  const byte = (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) ? code : CP1252[ch];
  if (byte !== undefined && DRAWN[byte - 32]) return byte;
  const plain = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const p = plain.charCodeAt(0);
  return plain.length === 1 && p >= 0x20 && p <= 0x7e ? p : 0x3f;
}

/** A soft hyphen is a place a word may break, not a letter: it is left out. */
function bytesOf(text: string): number[] {
  return Array.from(text.replace(/\u00ad/g, "")).map(byteOf);
}

/** Width of a line in points: its letters, less what the face takes out
 *  between pairs. `em` is the space added after each letter but the last, in
 *  ems, the way the page's letter-spacing is given. */
function widthOf(text: string, face: OfferFace, size: number, em = 0): number {
  const bytes = bytesOf(text);
  const { widths } = OFFER_FONTS[face];
  const pairs = kernOf(face);
  let units = 0;
  bytes.forEach((b, i) => {
    units += widths[b - 32];
    if (i > 0) units += pairs.get(bytes[i - 1] * 256 + b) ?? 0;
  });
  return (units / 1000 + em * Math.max(0, bytes.length - 1)) * size;
}

function wrap(text: string, face: OfferFace, size: number, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && widthOf(next, face, size) > max) {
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
function balance(text: string, face: OfferFace, size: number, max: number): string[] {
  let best = wrap(text, face, size, max);
  if (best.length < 2) return best;
  let low = max / best.length;
  let high = max;
  for (let i = 0; i < 12; i++) {
    const tryAt = (low + high) / 2;
    const lines = wrap(text, face, size, tryAt);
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
const fit = (text: string, face: OfferFace, size: number, max: number, em = 0): number =>
  Math.min(size, Math.floor((max / widthOf(text, face, 1, em)) * 10) / 10);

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

  /** One run. `em` is the page's letter-spacing. Where the face closes a pair
   *  of letters up (or opens it), the amount is written between the two. */
  const put = (text: string, x: number, baseline: number, size: number, face: OfferFace, color: Rgb, em = 0) => {
    const bytes = bytesOf(text);
    const pairs = kernOf(face);
    const parts: string[] = [];
    let run: number[] = [];
    bytes.forEach((b, i) => {
      const move = i > 0 ? pairs.get(bytes[i - 1] * 256 + b) ?? 0 : 0;
      if (move !== 0) {
        parts.push(`<${hex(run)}>`, String(-move));
        run = [];
      }
      run.push(b);
    });
    parts.push(`<${hex(run)}>`);
    ops.push(
      `BT /${fontOf(face)} ${num(size)} Tf ${rgb(color)} rg ${em ? `${num(em * size)} Tc ` : ""}${num(x)} ${num(up(baseline))} Td ` +
        `[${parts.join(" ")}] TJ${em ? " 0 Tc" : ""} ET`
    );
  };
  /** Where a face's baseline falls in a row that starts at `y`, the way a
   *  browser places it: the face's own height, centred in the row. */
  const baselineIn = (face: OfferFace, size: number, lineHeight: number): number =>
    y + lineHeight / 2 + ((OFFER_FONTS[face].ascent + OFFER_FONTS[face].descent) / 2000) * size;
  /** One line, centred on `cx`, in a row `lineHeight` tall that starts at `y`. */
  const mid = (text: string, size: number, lineHeight: number, face: OfferFace, color: Rgb, cx = CX, em = 0) => {
    put(text, cx - widthOf(text, face, size, em) / 2, baselineIn(face, size, lineHeight), size, face, color, em);
    y += lineHeight;
  };
  /** A centred paragraph, wrapped to `max` in lines of even length. */
  const lines = (text: string, size: number, lineHeight: number, face: OfferFace, color: Rgb, max = CONTENT_W, cx = CX) => {
    for (const line of balance(text, face, size, max)) mid(line, size, lineHeight, face, color, cx);
  };
  /** Capitals with space between the letters, centred. Returns the width. */
  const spaced = (text: string, size: number, lineHeight: number, color: Rgb, em: number): number => {
    const caps = text.toUpperCase();
    mid(caps, size, lineHeight, "semi", color, CX, em);
    return widthOf(caps, "semi", size, em);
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
    const w = spaced(text, 8.5, 14, ACCENT_TEXT, 0.18);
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
  spaced("ReclaimedHQ", 8.5, 12, INK, 0.32);
  y += 4;
  const welcome = first ? `Welcome, ${first}.` : "Welcome.";
  mid(welcome, fit(welcome, "crest", 30, PAGE_W - 96, 0.01), 34, "crest", INK, CX, 0.01);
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
    mid(loss, fit(loss, "crest", 28, CONTENT_W), 32, "crest", INK);
    y += 3;
    lines("Our estimate, from the numbers you gave us.", 10, 14, "text", MUTED);
    // The page's small button, as a link to the same second document. A file
    // has no page to be relative to, so it is only there with a full address.
    if (opts.answersUrl) {
      y += 8;
      const more = "See your answers";
      const w = widthOf(more, "semi", 9.3) + 22;
      const top = y;
      stroke(GOLD, 0.75, box(CX - w / 2, top, w, 20));
      mid(more, 9.3, 20, "semi", ACCENT_TEXT);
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
    mid(money(offer.setupFeeCad), 56, 54, "crestBold", INK);
    y += 3;
    lines(`One payment, then ${money(offer.monthlyRetainerCad)} a month once it's switched on.`, 13.5, 19, "semi", INK, INNER_W);
  } else {
    mid(money(offer.foundingFeeCad), 56, 54, "crestBold", INK);
    y += 3;
    lines("One payment. No monthly fee.", 13.5, 19, "semi", INK, INNER_W);
    lines("Not happy in the first 60 days of using it? You get every dollar back.", 11, 17, "text", INK, INNER_W);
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
      mid(text, 11.7, BUTTON_H, "bold", second ? ACCENT_TEXT : WHITE, bx + width / 2);
      links.push({ rect: [bx, up(top + BUTTON_H), bx + width, up(top)], href: link.href });
    });
  }
  y += 12;
  lines("After you pay, we email you one page that lists everything we're building for you.", 10, 14, "text", MUTED, INNER_W);
  y += 16 + INSET;
  stroke(INK, 1.5, box(MARGIN, frameTop, CONTENT_W, y - frameTop));
  stroke(GOLD, 0.75, box(MARGIN + INSET, frameTop + INSET, CONTENT_W - 2 * INSET, y - frameTop - 2 * INSET));

  // 4 · What they get: three plain columns, a gold line between them.
  y += 24;
  const head = "You run your business. We take care of the rest.";
  mid(head, fit(head, "crest", 15, CONTENT_W, 0.02), 20, "crest", INK, CX, 0.02);
  y += 14;
  const colW = CONTENT_W / 3;
  const colTop = y;
  let colBottom = y;
  COLUMNS.forEach((col, i) => {
    const cx = MARGIN + colW * (i + 0.5);
    y = colTop;
    mid(col.title, fit(col.title, "crestBold", 10.7, colW - 20, 0.04), 15, "crestBold", INK, cx, 0.04);
    y += 4;
    lines(col.body, 10.3, 14.5, "text", MUTED, colW - 32, cx);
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
  lines(first ? `It will be a pleasure looking after you, ${first}.` : "It will be a pleasure looking after you.", 12, 17, "text", INK);
  lines("If you need anything, call or text me directly.", 12, 17, "text", INK);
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
  const nameW = widthOf(FOUNDER.name, "bold", 10.3);
  const whoW = widthOf(who, "text", 10.3);
  const phoneW = widthOf(FOUNDER.phone, "text", 10.3);
  const base = baselineIn("text", 10.3, 15);
  let wx = CX - (nameW + whoW + phoneW) / 2;
  put(FOUNDER.name, wx, base, 10.3, "bold", INK);
  wx += nameW;
  put(who, wx, base, 10.3, "text", INK);
  wx += whoW;
  put(FOUNDER.phone, wx, base, 10.3, "text", INK);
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
  // has a number), 4 its content, then the fonts, the pictures, the links, the
  // info.
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  add("");
  add(stream("", content));
  // Each face is three objects: the font file, what a reader needs to know
  // about it, and the font the page names. The six letters and the plus in
  // front of a name are how a PDF says the font inside is only part of the
  // real one.
  const fonts = FACES.map((face) => {
    const f = OFFER_FONTS[face];
    const name = `RHQSUB+${f.name}`;
    const file = add(stream(`/Length1 ${f.length1} /Filter /FlateDecode`, Buffer.from(f.flate, "base64")));
    const about = add(
      `<< /Type /FontDescriptor /FontName /${name} /Flags 32 /FontBBox [${f.bbox.join(" ")}] /ItalicAngle 0 ` +
        `/Ascent ${f.ascent} /Descent ${f.descent} /CapHeight ${f.capHeight} /StemV ${f.stemV} /FontFile2 ${file} 0 R >>`
    );
    return add(
      `<< /Type /Font /Subtype /TrueType /BaseFont /${name} /FirstChar 32 /LastChar 255 /Widths [${f.widths.join(" ")}] ` +
        `/FontDescriptor ${about} 0 R /Encoding /WinAnsiEncoding >>`
    );
  });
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
      `/Resources << /Font << ${fonts.map((n, i) => `/F${i + 1} ${n} 0 R`).join(" ")} >>${pictures.length ? ` /XObject << ${pictures.join(" ")} >>` : ""} >>` +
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
