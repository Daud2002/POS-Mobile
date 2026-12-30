import { calculateOrderTotals } from '@/lib/orderMath';
import { PRA_LOGO, PRA_LOGO_SMALL, composePraMark } from '@/lib/praLogo';

import {
  buildReceipt,
  frameMargin,
  ReceiptData,
  renderReceiptText,
} from '../templates/receipt.template';
import { DEFAULT_PRINTER_PROFILE, PrinterProfile } from '../types';

const profile80: PrinterProfile = { ...DEFAULT_PRINTER_PROFILE };
const profile58: PrinterProfile = {
  ...DEFAULT_PRINTER_PROFILE,
  paperWidth: 58,
  charsPerLine: 32,
};

const receipt: ReceiptData = {
  store: {
    name: 'TapNtrade Demo Store',
    address: '123 Main Street, Lahore',
    phone: '+92 300 1234567',
  },
  invoiceNumber: 'ORD-1717257600000',
  date: new Date('2026-08-19T14:30:00'),
  customerName: 'Walk-in',
  dispatchedBy: 'Store Owner',
  items: [
    { name: 'Coca Cola 1.5L', quantity: 2, unitPrice: 180, discount: 0, total: 360 },
    { name: 'Lays Masala Chips', quantity: 1, unitPrice: 120, discount: 20, total: 100 },
  ],
  rawSubtotal: 480,
  totalDiscount: 20,
  tax: 0,
  total: 460,
  paymentMethod: 'Cash',
  currency: 'PKR',
};

/** Text lines, excluding the trailing feed. */
function lines(data: ReceiptData, profile: PrinterProfile): string[] {
  return renderReceiptText(data, profile).split('\n');
}

/**
 * The frame characters as printedRows() sees them: CP437 bytes read back as
 * their raw char codes. 0xB3 is the vertical rule, 0xDA/0xC0/0xC3 the left
 * edge of top/bottom/mid rules, 0xBF/0xD9/0xB4 the right edges.
 */
const FRAME_STARTS = [0xb3, 0xda, 0xc0, 0xc3].map((c) => String.fromCharCode(c));
const FRAME_ENDS = [0xb3, 0xbf, 0xd9, 0xb4].map((c) => String.fromCharCode(c));

/**
 * Each printed line with the number of COLUMNS it occupies on paper.
 *
 * Walks the raw ESC/POS stream so double-width characters (GS ! 0x11) are
 * counted as the two columns they actually consume.
 */
function printedRows(bytes: Uint8Array): Array<{ text: string; columns: number }> {
  const rows: Array<{ text: string; columns: number }> = [];
  let text = '';
  let columns = 0;
  let doubled = false;

  for (let i = 0; i < bytes.length; i += 1) {
    const byte = bytes[i];

    if (byte === 0x1b) {
      // ESC @ takes no parameter; the rest here take one.
      i += bytes[i + 1] === 0x40 ? 1 : 2;
      continue;
    }
    if (byte === 0x1d) {
      if (bytes[i + 1] === 0x21) doubled = (bytes[i + 2] & 0x10) !== 0;
      i += 2;
      continue;
    }
    if (byte === 0x0a) {
      rows.push({ text, columns });
      text = '';
      columns = 0;
      continue;
    }
    text += String.fromCharCode(byte);
    columns += doubled ? 2 : 1;
  }

  if (text) rows.push({ text, columns });
  return rows;
}

describe('receipt layout', () => {
  it('renders every line within the paper width at 32 columns', () => {
    for (const line of lines(receipt, profile58)) {
      expect(line.length).toBeLessThanOrEqual(32);
    }
  });

  it('renders every line within the paper width at 48 columns', () => {
    for (const line of lines(receipt, profile80)) {
      expect(line.length).toBeLessThanOrEqual(48);
    }
  });

  it('prints the store header, order meta, items and totals', () => {
    const text = renderReceiptText(receipt, profile58);

    expect(text).toContain('TAPNTRADE DEMO STORE');
    expect(text).toContain('Phone: +92 300 1234567');
    // Only the numeric half of ORD-<epoch> is displayed, as on web.
    expect(text).toContain('1717257600000');
    expect(text).toContain('Customer Copy');
    expect(text).toContain('Order No:');
    expect(text).toContain('by: Store Owner');
    expect(text).not.toContain('Served by');
    expect(text).toContain('Coca Cola');
    expect(text).toContain('Items:');
    expect(text).toContain('PAYABLE');
    expect(text).toContain('Thank you for visiting :)');
    expect(text).toContain('tapntrade.store');
  });

  /**
   * "Order No: 42 … Customer Copy" is ONE row: the number straight after its
   * label, the copy label at the right edge — as on the web receipt.
   */
  it('prints the order number and Customer Copy on the same row', () => {
    const restaurant: ReceiptData = { ...receipt, invoiceNumber: '#42', orderTypeLabel: 'Dine-in' };
    const row = lines(restaurant, profile80).find((l) => l.includes('Order No:'));
    expect(row).toBeDefined();
    expect(row).toContain('Order No: 42');
    expect(row!.trimEnd().endsWith('Customer Copy ' + String.fromCharCode(0xb3))).toBe(true);
  });

  it('pushes the server to the right edge of the order-type row', () => {
    const restaurant: ReceiptData = { ...receipt, invoiceNumber: '#42', orderTypeLabel: 'Dine-in' };
    const row = lines(restaurant, profile80).find((l) => l.includes('Dine-in'));
    expect(row!.trimEnd().endsWith('by: Store Owner ' + String.fromCharCode(0xb3))).toBe(true);
  });

  /**
   * The frame is the whole point of the layout: one row a column too wide and
   * the border visibly zigzags down the paper. It sits inside the paper, after
   * a margin of blank columns, so a framed row is the margin plus the frame.
   *
   * Measured from the BYTES, not the decoded text: a character printed after
   * `GS ! 0x11` is double width and occupies two columns, so the big PAYABLE
   * figure is 8 characters but 16 columns. Counting string length would call a
   * correctly-aligned row broken.
   */
  it('draws a closed frame, inset from the edge, on both paper widths', () => {
    for (const [profile, width] of [
      [profile58, 32],
      [profile80, 48],
    ] as const) {
      const margin = frameMargin(width);
      const rows = printedRows(buildReceipt(receipt, profile));
      const framed = rows.filter((r) => FRAME_STARTS.includes(r.text.trimStart()[0]));

      expect(framed.length).toBeGreaterThan(8);
      for (const row of framed) {
        expect(row.text.startsWith(' '.repeat(margin))).toBe(true);
        expect(row.text[margin]).not.toBe(' ');
        expect([row.text, row.columns]).toEqual([row.text, width - margin]);
        expect(FRAME_ENDS.includes(row.text[row.text.length - 1])).toBe(true);
      }
    }
  });

  /** The rider works from this paper — name, phone and address must be on it. */
  it('prints the customer details on a delivery order', () => {
    const delivery: ReceiptData = {
      ...receipt,
      tableName: null,
      orderTypeLabel: 'Delivery',
      customerName: 'Ali Raza',
      customerPhone: '0300-1234567',
      deliveryAddress: '12 Main Street, Model Town',
    };
    const text = renderReceiptText(delivery, profile80);

    expect(text).toContain('Delivery');
    expect(text).toContain('Ali Raza');
    expect(text).toContain('Phone: 0300-1234567');
    expect(text).toContain('Deliver to: 12 Main Street, Model');

    // And a long address must wrap inside the frame, not burst it.
    const rows = printedRows(buildReceipt(delivery, profile58)).filter((r) =>
      FRAME_STARTS.includes(r.text.trimStart()[0]),
    );
    for (const row of rows) {
      expect([row.text, row.columns]).toEqual([row.text, 32 - frameMargin(32)]);
    }
  });

  it('heads the item table', () => {
    const wide = renderReceiptText(receipt, profile80);
    expect(wide).toContain('Item');
    expect(wide).toContain('Rate');

    // 58mm drops the rate column so the dish name keeps usable width.
    const narrow = renderReceiptText(receipt, profile58);
    expect(narrow).toContain('Qty');
    expect(narrow).toContain('Amount');
    expect(narrow).not.toContain('Rate');
  });

  it('formats money with the store currency symbol', () => {
    expect(renderReceiptText(receipt, profile58)).toContain('Rs460.00');
  });

  it('prints a discount line only when there is a discount', () => {
    expect(renderReceiptText(receipt, profile58)).toContain('Discount');

    const noDiscount = { ...receipt, totalDiscount: 0, items: [receipt.items[0]] };
    expect(renderReceiptText(noDiscount, profile58)).not.toContain('Discount');
  });

  it('prints the delivery charge between the food and the payable, only when there is one', () => {
    const delivery: ReceiptData = {
      ...receipt,
      orderTypeLabel: 'Delivery',
      deliveryAddress: '12 Main Street',
      deliveryCharge: 150,
      total: 610,
    };
    const text = renderReceiptText(delivery, profile80);
    expect(text).toContain('Delivery charges');
    expect(text).toContain('Rs150.00');
    expect(text.indexOf('Discount')).toBeLessThan(text.indexOf('Delivery charges'));
    expect(text.indexOf('Delivery charges')).toBeLessThan(text.indexOf('PAYABLE'));

    expect(renderReceiptText({ ...receipt, deliveryCharge: 0 }, profile80)).not.toContain(
      'Delivery charges',
    );
    expect(renderReceiptText(receipt, profile80)).not.toContain('Rider');
  });

  it('omits the tax line when tax is zero, matching the web receipt', () => {
    expect(renderReceiptText(receipt, profile58)).not.toContain('Tax');
    expect(renderReceiptText({ ...receipt, tax: 15 }, profile58)).toContain('Tax');
  });

  it('marks reprints so a duplicate is distinguishable from the original', () => {
    expect(renderReceiptText({ ...receipt, isReprint: true }, profile58)).toContain(
      '*** REPRINT ***',
    );
  });

  it('wraps a long product name instead of truncating it', () => {
    const longName = {
      ...receipt,
      items: [
        {
          name: 'Nestle Milkpak Full Cream Milk One Litre Carton',
          quantity: 1,
          unitPrice: 250,
          discount: 0,
          total: 250,
        },
      ],
    };

    const text = renderReceiptText(longName, profile58);

    // Wrapped across framed continuation rows rather than clipped, so the
    // first and LAST words both survive.
    expect(text).toContain('Nestle');
    expect(text).toContain('Carton');

    for (const line of text.split('\n')) {
      expect(line.length).toBeLessThanOrEqual(32);
    }
  });

  it('survives a 30-item receipt without any line overflowing', () => {
    const many: ReceiptData = {
      ...receipt,
      items: Array.from({ length: 30 }, (_, i) => ({
        name: `Product Number ${i + 1} With A Long Name`,
        quantity: i + 1,
        unitPrice: 99.5,
        discount: 0,
        total: 99.5 * (i + 1),
      })),
    };

    for (const line of lines(many, profile58)) {
      expect(line.length).toBeLessThanOrEqual(32);
    }
  });

  it('produces a byte stream, not a string', () => {
    const bytes = buildReceipt(receipt, profile58);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(0);
    // ESC @ must lead.
    expect(Array.from(bytes.slice(0, 2))).toEqual([0x1b, 0x40]);
  });

  it('appends a cut only when autoCut is enabled', () => {
    const withCut = buildReceipt(receipt, { ...profile58, autoCut: true });
    const withoutCut = buildReceipt(receipt, { ...profile58, autoCut: false });

    const hasCut = (bytes: Uint8Array) => {
      for (let i = 0; i < bytes.length - 2; i += 1) {
        if (bytes[i] === 0x1d && bytes[i + 1] === 0x56) return true;
      }
      return false;
    };

    expect(hasCut(withCut)).toBe(true);
    expect(hasCut(withoutCut)).toBe(false);
  });
});

describe('order totals', () => {
  // These must match Frontend/src/pages/cashier/POSScreen.tsx:272-279 exactly:
  // POST /orders takes `total` verbatim from the client, so any drift here
  // writes different totals than the web POS for an identical cart.
  it('subtracts per-item discounts from the subtotal', () => {
    const totals = calculateOrderTotals([
      { price: 180, quantity: 2, itemDiscountPerUnit: 0 },
      { price: 120, quantity: 1, itemDiscountPerUnit: 20 },
    ]);

    expect(totals.rawSubtotal).toBe(480);
    expect(totals.itemDiscounts).toBe(20);
    expect(totals.subtotal).toBe(460);
    expect(totals.tax).toBe(0);
    expect(totals.total).toBe(460);
  });

  it('applies a percentage discount on top of the discounted subtotal', () => {
    const totals = calculateOrderTotals(
      [{ price: 100, quantity: 2, itemDiscountPerUnit: 10 }],
      10,
    );

    expect(totals.subtotal).toBe(180);
    expect(totals.percentageDiscountAmt).toBe(18);
    // `discount` sent to the API is itemDiscounts + percentageDiscountAmt...
    expect(totals.totalDiscount).toBe(38);
    // ...but `total` subtracts only the percentage part, because the item
    // discounts are already inside `subtotal`.
    expect(totals.total).toBe(162);
  });

  it('returns zeros for an empty cart', () => {
    const totals = calculateOrderTotals([]);
    expect(totals.total).toBe(0);
    expect(totals.rawSubtotal).toBe(0);
  });

  it('rounds to 2dp so floating point drift never reaches the API', () => {
    const totals = calculateOrderTotals([
      { price: 0.1, quantity: 3, itemDiscountPerUnit: 0 },
    ]);
    expect(totals.total).toBe(0.3);
  });
});

describe('a PRA tax receipt', () => {
  // Not a real code, but its size and shape: 41 modules, as the PRA link makes.
  const qr = Array.from({ length: 41 }, (_, y) =>
    Array.from({ length: 41 }, (_x, x) => ((x * 7 + y * 13 + x * y) % 3 === 0 ? '1' : '0')).join(''),
  );
  const taxed: ReceiptData = {
    ...receipt,
    paymentMethod: undefined,
    tax: 73.6,
    taxRate: 16,
    total: 533.6,
    fiscal: {
      status: 'issued',
      environment: 'production',
      number: '90000520261216010001',
      usin: 'ORD-1797392818660-D21E',
      pntn: 'P1234567-8',
      businessName: 'Snack Fuel Foods',
      paymentMethod: 'cash',
      taxRate: 16,
      error: null,
      verifyUrl: 'https://x',
      qr,
    },
  };

  for (const [name, profile] of [['58mm', profile58], ['80mm', profile80]] as const) {
    it(`carries everything PRA asks for on ${name}`, () => {
      const text = renderReceiptText(taxed, profile);
      for (const part of [
        'Snack Fuel Foods', 'PNTN: P1234567-8', 'Sales tax (16%)', 'Payment: CASH',
        'Invoice No:', '90000520261216010001', '[QR CODE]', 'Scan to verify with PRA',
      ]) {
        expect(text).toContain(part);
      }
      expect(text).not.toContain('TEST');
    });

    it(`prints PRA's logo and the QR code dot for dot on ${name}, the code large enough to scan`, () => {
      const bytes = buildReceipt(taxed, profile);
      // Stitch the raster bands back into one picture.
      const rows: Uint8Array[] = [];
      let widthBytes = 0;
      for (let i = 0; i < bytes.length - 8; i += 1) {
        if (bytes[i] !== 0x1d || bytes[i + 1] !== 0x76 || bytes[i + 2] !== 0x30) continue;
        widthBytes = bytes[i + 4] | (bytes[i + 5] << 8);
        const height = bytes[i + 6] | (bytes[i + 7] << 8);
        for (let y = 0; y < height; y += 1) rows.push(bytes.slice(i + 8 + y * widthBytes, i + 8 + (y + 1) * widthBytes));
        i += 7 + widthBytes * height;
      }
      const paper = profile.charsPerLine * 12;
      expect(widthBytes * 8).toBe(paper);

      const scale = Math.max(3, Math.floor((paper * 0.39) / qr.length));
      const mark = composePraMark(qr, paper, scale);
      // Logo beside the code on both papers: the large one on wide paper, the small on narrow.
      expect(mark.sideBySide).toBe(true);
      expect(mark.logo.rows).toBe(paper === 576 ? PRA_LOGO.rows : PRA_LOGO_SMALL.rows);
      // Four modules of clear paper above and below the picture.
      const quiet = 4 * scale;
      expect(rows).toHaveLength(mark.rows.length + quiet * 2);
      for (let y = 0; y < quiet; y += 1) expect(rows[y].every((b) => b === 0)).toBe(true);
      for (let y = rows.length - quiet; y < rows.length; y += 1) expect(rows[y].every((b) => b === 0)).toBe(true);

      // Every dot on the paper is the dot of the composed picture: logo and code alike.
      const printed = rows
        .slice(quiet, rows.length - quiet)
        .map((row) => Array.from({ length: paper }, (_v, x) => (row[x >> 3] & (0x80 >> (x & 7)) ? '1' : '0')).join(''));
      expect(printed).toEqual(mark.rows);

      // And in that picture: the code readable module by module, the logo whole.
      const read = qr.map((row, r) =>
        [...row].map((_c, c) => printed[mark.qr.y + r * scale + (scale >> 1)][mark.qr.x + c * scale + (scale >> 1)]).join(''),
      );
      expect(read).toEqual(qr);
      expect(mark.logo.rows.map((row, r) => printed[mark.logo.y + r].slice(mark.logo.x, mark.logo.x + row.length))).toEqual(mark.logo.rows);
      expect(mark.qr.x).toBeGreaterThanOrEqual(quiet);
    });

    it(`says so on ${name} when the PRA number has not arrived, and marks a test twice`, () => {
      const pending = renderReceiptText(
        { ...taxed, fiscal: { ...taxed.fiscal!, status: 'pending', number: null, qr: null, environment: 'sandbox' } },
        profile,
      );
      expect(pending.replace(/\s+/g, ' ')).toContain('PRA invoice number pending');
      expect(pending).not.toContain('[QR CODE]');
      expect(pending.split('TEST - NOT A TAX INVOICE')).toHaveLength(3);
    });
  }

  it('changes nothing on a bill without tax', () => {
    const plain = buildReceipt(receipt, profile80);
    expect(buildReceipt({ ...receipt, taxRate: null, taxInclusive: false, fiscal: null }, profile80)).toEqual(plain);
  });
});

describe('a counter receipt', () => {
  const counter = {
    total: 460,
    cash: { rate: 16, tax: 73.6, total: 533.6 },
    digital: { rate: 5, tax: 23, total: 483 },
  };
  // Handed an order that already has a tax invoice and a payment, to prove none of it prints.
  const slip: ReceiptData = {
    ...receipt,
    tax: 73.6,
    taxRate: 16,
    total: 533.6,
    isReprint: true,
    counter,
    fiscal: {
      status: 'issued',
      environment: 'production',
      number: '90000520261216010001',
      usin: 'ORD-1',
      pntn: 'P1234567-8',
      businessName: 'Snack Fuel Foods',
      paymentMethod: 'cash',
      taxRate: 16,
      error: null,
      verifyUrl: 'https://x',
      qr: ['101', '010', '101'],
    },
  };

  for (const [name, profile] of [['58mm', profile58], ['80mm', profile80]] as const) {
    it(`prints the amount without tax and both ways of paying on ${name}, inside a closed frame`, () => {
      const text = renderReceiptText(slip, profile);
      for (const part of [
        'Counter Receipt', 'Coca Cola', 'TOTAL', 'Rs460.00', 'With sales tax:',
        'Cash (16%)', 'Rs533.60', 'Card / online (5%)', 'Rs483.00', 'Not the final bill',
      ]) {
        expect(text).toContain(part);
      }

      const margin = frameMargin(profile.charsPerLine);
      const framedRows = printedRows(buildReceipt(slip, profile)).filter((row) =>
        FRAME_STARTS.includes(row.text.trimStart()[0]),
      );
      expect(framedRows.length).toBeGreaterThan(8);
      for (const row of framedRows) {
        expect(row.columns).toBe(profile.charsPerLine - margin);
        expect(FRAME_ENDS).toContain(row.text[row.text.length - 1]);
      }
    });

    it(`is not a tax invoice on ${name}, even for an order that has one`, () => {
      const text = renderReceiptText(slip, profile);
      for (const part of [
        'Customer Copy', 'PAYABLE', 'Sales tax (16%)', 'Paid by', 'Payment:', 'PRA Invoice', 'PNTN',
        'Snack Fuel Foods', '[QR CODE]', 'REPRINT', 'Thank you',
      ]) {
        expect(text).not.toContain(part);
      }
    });
  }

  it('shows one amount where no tax is charged, or the prices already include it', () => {
    const untaxed = renderReceiptText({ ...receipt, counter: { total: 460, cash: null, digital: null } }, profile80);
    expect(untaxed).toContain('TOTAL');
    expect(untaxed).not.toContain('With sales tax');

    const inside = { rate: 16, tax: 63.45, total: 460 };
    const inclusive = renderReceiptText(
      { ...receipt, counter: { total: 460, cash: inside, digital: { ...inside, rate: 5 } } },
      profile80,
    );
    expect(inclusive).not.toContain('With sales tax');
  });

  it('never opens the cash drawer: nothing is paid yet', () => {
    const drawer = { ...profile80, openCashDrawer: true };
    const kick = (bytes: Uint8Array) => bytes.some((b, i) => b === 0x1b && bytes[i + 1] === 0x70);
    expect(kick(buildReceipt(receipt, drawer))).toBe(true);
    expect(kick(buildReceipt(slip, drawer))).toBe(false);
  });
});

describe('a bill with a running order number', () => {
  const bill: ReceiptData = {
    ...receipt,
    store: { ...receipt.store, name: 'Snack Fuel' },
    invoiceNumber: '#42',
    orderNo: 'ORD-0042',
    paymentMethod: undefined,
    tax: 73.6,
    taxRate: 16,
    total: 533.6,
    fiscal: {
      status: 'issued',
      environment: 'production',
      number: '90000520261216010001',
      usin: 'ORD-0042',
      pntn: 'I937182-3',
      businessName: 'M/S Snack Fuel',
      paymentMethod: 'cash',
      taxRate: 16,
      error: null,
      verifyUrl: 'https://x',
      qr: ['101', '010', '101'],
    },
  };

  for (const [name, profile] of [['58mm', profile58], ['80mm', profile80]] as const) {
    it(`prints the one number big, without a label, on ${name}`, () => {
      const rows = printedRows(buildReceipt(bill, profile));
      const at = rows.findIndex((row) => row.text.includes('ORD-0042'));
      expect(at).toBeGreaterThan(-1);
      // Double width: the eight characters of the number take sixteen columns.
      expect(rows[at].columns).toBe(profile.charsPerLine - frameMargin(profile.charsPerLine));
      expect(rows[at].text.length).toBe(rows[at].columns - 8);
      expect(rows.map((row) => row.text).join(' ')).not.toContain('Order No');
      // Beside the number on wide paper, under it on narrow.
      expect(rows[name === '80mm' ? at : at + 1].text).toContain('Customer Copy');
    });
  }

  it('does not print that number again as the invoice number, nor the shop name twice', () => {
    const text = renderReceiptText(bill, profile80);
    // "Invoice No:" is PRA's number now; our own number is not printed a second time.
    expect(text).not.toMatch(/(Invoice|Bill) No: ORD-0042/);
    expect(text.split('ORD-0042')).toHaveLength(2);
    expect(text).toContain('Invoice No:');
    expect(text).not.toContain('PRA Invoice No');
    expect(text).toContain('SNACK FUEL');
    expect(text).not.toContain('M/S Snack Fuel');
    expect(text).toContain('PNTN: I937182-3');
  });

  it('still prints an older order as it always did', () => {
    const old: ReceiptData = { ...bill, orderNo: undefined, fiscal: { ...bill.fiscal!, usin: 'ORD-48213907', businessName: 'Mir Foods (Pvt) Ltd' } };
    const text = renderReceiptText(old, profile80);
    expect(text).toContain('Order No: 42');
    expect(text).toContain('Bill No: ORD-48213907');
    expect(text.split('Invoice No:')).toHaveLength(2);
    expect(text).toContain('Mir Foods (Pvt) Ltd');
  });
});
