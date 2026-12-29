import { PRA_LOGO, PRA_LOGO_PNG_BASE64, PRA_LOGO_SMALL, composePraMark } from '../praLogo';

describe("PRA's logo, as dots", () => {
  it.each([
    ['for 80mm paper', PRA_LOGO],
    ['for 58mm paper', PRA_LOGO_SMALL],
  ])('%s is one row of 0 and 1 per dot row, all the same width', (_name, art) => {
    expect(art.rows).toHaveLength(art.height);
    expect(art.rows.every((row) => row.length === art.width && /^[01]+$/.test(row))).toBe(true);
    // A real picture: neither blank nor solid, and inked right to its edges.
    const ink = art.rows.join('').split('1').length - 1;
    expect(ink / (art.width * art.height)).toBeGreaterThan(0.2);
    expect(ink / (art.width * art.height)).toBeLessThan(0.8);
    expect(art.rows[0]).toContain('1');
    expect(art.rows[art.height - 1]).toContain('1');
    expect(art.rows.some((row) => row[0] === '1')).toBe(true);
    expect(art.rows.some((row) => row[art.width - 1] === '1')).toBe(true);
  });

  it('is the stacked form: the letters, a clear strip, then the name in a solid bar the same width', () => {
    for (const art of [PRA_LOGO, PRA_LOGO_SMALL]) {
      const clear = art.rows.findIndex((row) => !row.includes('1'));
      expect(clear).toBeGreaterThan(art.height / 2);
      const bar = art.rows.slice(clear).findIndex((row) => row.includes('1')) + clear;
      expect(bar - clear).toBeGreaterThanOrEqual(2);
      // The bar's first and last rows are ink from edge to edge.
      expect(art.rows[bar]).toBe('1'.repeat(art.width));
      expect(art.rows[art.height - 1]).toBe('1'.repeat(art.width));
      // And the name is cut out of it in white.
      expect(art.rows.slice(bar).some((row) => row.includes('0'))).toBe(true);
    }
    expect(PRA_LOGO_SMALL.width).toBeLessThan(PRA_LOGO.width);
    expect(PRA_LOGO_SMALL.height).toBeLessThan(PRA_LOGO.height);
  });

  it('comes as a PNG too', () => {
    expect(PRA_LOGO_PNG_BASE64.startsWith('iVBORw0KGgo')).toBe(true);
    expect(PRA_LOGO_PNG_BASE64).toMatch(/^[A-Za-z0-9+/]+=*$/);
  });
});

describe('composePraMark', () => {
  // Not a real code, but its size and shape: 41 modules, as the PRA link makes.
  const qr = Array.from({ length: 41 }, (_, y) =>
    Array.from({ length: 41 }, (_x, x) => ((x * 7 + y * 13 + x * y) % 3 === 0 ? '1' : '0')).join(''),
  );
  type Mark = ReturnType<typeof composePraMark>;
  const dot = (mark: Mark, x: number, y: number) => mark.rows[y]?.[x] ?? '0';
  const readQr = (mark: Mark, scale: number) =>
    qr.map((row, r) =>
      [...row].map((_c, c) => dot(mark, mark.qr.x + c * scale + (scale >> 1), mark.qr.y + r * scale + (scale >> 1))).join(''),
    );
  const readLogo = (mark: Mark) =>
    mark.logo.rows.map((row, r) => [...row].map((_c, c) => dot(mark, mark.logo.x + c, mark.logo.y + r)).join(''));

  it.each([
    ['80mm', 576, 5, PRA_LOGO],
    ['58mm', 384, 3, PRA_LOGO_SMALL],
  ])('sets the logo to the left of the code on %s paper, both whole', (_name, paper, scale, art) => {
    const mark = composePraMark(qr, paper, scale);
    expect(mark.sideBySide).toBe(true);
    expect(mark.logo.rows).toBe(art.rows);
    expect(mark.rows.every((row) => row.length === paper)).toBe(true);
    expect(readQr(mark, scale)).toEqual(qr);
    expect(readLogo(mark)).toEqual(art.rows);

    // The logo is no taller than the code and centred against it; the pair is centred on the paper.
    expect(art.height).toBeLessThanOrEqual(mark.qr.size);
    expect(mark.rows).toHaveLength(41 * scale);
    expect(mark.qr.y).toBe(0);
    expect(Math.abs(mark.logo.y * 2 + art.height - mark.rows.length)).toBeLessThanOrEqual(1);
    expect(mark.logo.x).toBeGreaterThanOrEqual(16);
    expect(mark.qr.x + mark.qr.size).toBeLessThanOrEqual(paper - 16);
    expect(Math.abs(mark.logo.x - (paper - (mark.qr.x + mark.qr.size)))).toBeLessThanOrEqual(1);

    // Four clear modules between the logo and the code: its quiet zone.
    const gapFrom = mark.logo.x + art.width;
    expect(mark.qr.x - gapFrom).toBe(4 * scale);
    expect(mark.rows.every((row) => !row.slice(gapFrom, mark.qr.x).includes('1'))).toBe(true);
  });

  it('puts the small logo above the code only where the two cannot fit across', () => {
    const scale = 5;
    const paper = 300;
    const mark = composePraMark(qr, paper, scale);
    expect(mark.sideBySide).toBe(false);
    expect(mark.logo.rows).toBe(PRA_LOGO_SMALL.rows);
    expect(mark.rows.every((row) => row.length === paper)).toBe(true);
    expect(mark.rows).toHaveLength(PRA_LOGO_SMALL.height + 4 * scale + 41 * scale);
    expect(readQr(mark, scale)).toEqual(qr);
    expect(readLogo(mark)).toEqual(PRA_LOGO_SMALL.rows);
    expect(mark.logo.y).toBe(0);
    expect(mark.qr.y).toBe(PRA_LOGO_SMALL.height + 4 * scale);
    // Clear paper between them, and each centred.
    for (let y = PRA_LOGO_SMALL.height; y < mark.qr.y; y += 1) expect(mark.rows[y]).not.toContain('1');
    expect(Math.abs(mark.logo.x * 2 + PRA_LOGO_SMALL.width - paper)).toBeLessThanOrEqual(1);
    expect(Math.abs(mark.qr.x * 2 + mark.qr.size - paper)).toBeLessThanOrEqual(1);
  });
});
