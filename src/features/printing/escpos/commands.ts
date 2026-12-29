/**
 * Raw ESC/POS command bytes.
 *
 * The web app sends exactly one of these — ESC @ — and does everything else
 * with space padding. Mobile uses the real command set so receipts can be bold,
 * centered, cut, and carry a logo.
 *
 * Reference: Epson ESC/POS Command Reference. These are the commands supported
 * by essentially every generic 58/80 mm thermal printer.
 */

const ESC = 0x1b;
const GS = 0x1d;

export const Cmd = {
  /** ESC @ — initialize. Clears bold/align/size left over from a prior job. */
  INIT: Uint8Array.from([ESC, 0x40]),

  /** LF — print and line feed. */
  LF: Uint8Array.from([0x0a]),

  /** ESC a n — 0 left, 1 center, 2 right. */
  align(mode: 'left' | 'center' | 'right'): Uint8Array {
    const n = mode === 'center' ? 1 : mode === 'right' ? 2 : 0;
    return Uint8Array.from([ESC, 0x61, n]);
  },

  /** ESC E n — emphasized (bold) on/off. */
  bold(on: boolean): Uint8Array {
    return Uint8Array.from([ESC, 0x45, on ? 1 : 0]);
  },

  /** ESC - n — underline off / 1-dot / 2-dot. */
  underline(weight: 0 | 1 | 2): Uint8Array {
    return Uint8Array.from([ESC, 0x2d, weight]);
  },

  /**
   * GS ! n — character size. High nibble is the width multiplier, low nibble
   * the height multiplier, each 1..8 expressed as 0..7.
   *
   * NOTE: a width multiplier above 1 halves (or worse) the effective characters
   * per line, so never use it on a column-aligned row.
   */
  size(width: number, height: number): Uint8Array {
    const w = Math.max(1, Math.min(8, width)) - 1;
    const h = Math.max(1, Math.min(8, height)) - 1;
    return Uint8Array.from([GS, 0x21, (w << 4) | h]);
  },

  /** ESC t n — select character code table (codepage). */
  codepage(n: number): Uint8Array {
    return Uint8Array.from([ESC, 0x74, n]);
  },

  /**
   * GS v 0 — a solid horizontal line as a raster bit image.
   *
   * A line the printer DRAWS, not a character it looks up, so it prints the
   * same on every code page — box-drawing glyphs came out as boxes on the
   * kitchen printer. `widthDots` is the full print width; `inset` leaves that
   * many dots blank either side, and `space` blank rows above and below give
   * the line room from the text around it.
   */
  rasterLine(widthDots: number, thickness: number, inset = 0, space = 0): Uint8Array {
    const widthBytes = Math.ceil(widthDots / 8);
    const height = thickness + space * 2;
    const row = new Uint8Array(widthBytes);
    for (let x = inset; x < widthDots - inset; x += 1) row[x >> 3] |= 0x80 >> (x & 7);

    const out = new Uint8Array(8 + widthBytes * height);
    out.set([GS, 0x76, 0x30, 0, widthBytes & 0xff, widthBytes >> 8, height & 0xff, height >> 8]);
    for (let y = space; y < space + thickness; y += 1) out.set(row, 8 + y * widthBytes);
    return out;
  },

  /**
   * GS v 0 — a QR code as a raster bit image, centred on the paper.
   *
   * Drawn rather than asked for with the printer's own QR command, which many
   * of the cheap Bluetooth printers these phones pair with do not have. Each
   * module is a square of whole dots, with the four modules of clear paper
   * the standard wants above and below. Sent in bands: a small printer's
   * buffer cannot take the whole picture at once.
   */
  qr(rows: string[], widthDots: number, scale: number): Uint8Array[] {
    const widthBytes = Math.ceil(widthDots / 8);
    const left = Math.max(0, Math.floor((widthDots - rows.length * scale) / 2));
    const quiet = '0'.repeat(rows.length);
    const padded = [...Array(4).fill(quiet), ...rows, ...Array(4).fill(quiet)];

    const lines = padded.map((row) => {
      const line = new Uint8Array(widthBytes);
      for (let c = 0; c < row.length; c += 1) {
        if (row[c] !== '1') continue;
        for (let x = left + c * scale; x < left + (c + 1) * scale; x += 1) line[x >> 3] |= 0x80 >> (x & 7);
      }
      return line;
    });

    const bands: Uint8Array[] = [];
    const perBand = Math.max(1, Math.floor(96 / scale));
    for (let at = 0; at < lines.length; at += perBand) {
      const part = lines.slice(at, at + perBand);
      const height = part.length * scale;
      const out = new Uint8Array(8 + widthBytes * height);
      out.set([GS, 0x76, 0x30, 0, widthBytes & 0xff, widthBytes >> 8, height & 0xff, height >> 8]);
      part.forEach((line, r) => {
        for (let y = 0; y < scale; y += 1) out.set(line, 8 + (r * scale + y) * widthBytes);
      });
      bands.push(out);
    }
    return bands;
  },

  /**
   * A picture given at the printer's own dots: one string of 0 and 1 per row,
   * as wide as the paper. For PRA's logo beside the QR code, which have to be
   * one picture to sit side by side. Sent in bands, as the QR code is.
   */
  bitmap(rows: string[], widthDots: number): Uint8Array[] {
    const widthBytes = Math.ceil(widthDots / 8);
    const bands: Uint8Array[] = [];
    const perBand = 96;
    for (let at = 0; at < rows.length; at += perBand) {
      const part = rows.slice(at, at + perBand);
      const out = new Uint8Array(8 + widthBytes * part.length);
      out.set([GS, 0x76, 0x30, 0, widthBytes & 0xff, widthBytes >> 8, part.length & 0xff, part.length >> 8]);
      part.forEach((row, r) => {
        const base = 8 + r * widthBytes;
        for (let x = 0; x < row.length && x < widthDots; x += 1) {
          if (row[x] === '1') out[base + (x >> 3)] |= 0x80 >> (x & 7);
        }
      });
      bands.push(out);
    }
    return bands;
  },

  /** ESC 3 n — set line spacing to n dots (default is 30–34). */
  lineSpacing(dots: number): Uint8Array {
    return Uint8Array.from([ESC, 0x33, Math.max(0, Math.min(255, dots))]);
  },

  /** ESC 2 — restore default line spacing. */
  DEFAULT_LINE_SPACING: Uint8Array.from([ESC, 0x32]),

  /** ESC d n — feed n lines. Replaces the web version's literal '\n\n\n'. */
  feed(lines: number): Uint8Array {
    return Uint8Array.from([ESC, 0x64, Math.max(0, Math.min(255, lines))]);
  },

  /**
   * GS V m — cut. 66 ('B') is "feed then partial cut", the safest choice: a
   * full cut on a printer without a cutter is a no-op, but a cut without the
   * feed slices through the last printed line.
   */
  cut(feedDots = 3): Uint8Array {
    return Uint8Array.from([GS, 0x56, 66, Math.max(0, Math.min(255, feedDots))]);
  },

  /**
   * ESC p m t1 t2 — pulse the cash drawer kick-out connector.
   * m=0 is pin 2 (the common wiring); t1/t2 are on/off times in 2 ms units.
   */
  cashDrawer(): Uint8Array {
    return Uint8Array.from([ESC, 0x70, 0x00, 0x19, 0xfa]);
  },
} as const;

/**
 * Character code tables. CP437 is the universal default — every ESC/POS
 * printer supports it, and it covers £ and ¥ natively.
 */
export const Codepage = {
  CP437: 0,
  CP850: 2,
  CP858: 19,
  CP1252: 16,
} as const;

export type CodepageValue = (typeof Codepage)[keyof typeof Codepage];

/** Concatenates command/text chunks into a single buffer for one write. */
export function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}
