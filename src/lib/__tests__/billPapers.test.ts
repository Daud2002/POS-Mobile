import { ApiError } from '@/api/client';

import {
  NO_SLIPS, anySlip, billPrintLabel, counterPayableRows, methodsForPrintedBill, paperError,
} from '../billPapers';

describe('anySlip', () => {
  it("is the customer's bill only when neither box is ticked", () => {
    expect(anySlip(NO_SLIPS)).toBe(false);
    expect(anySlip({ kitchen: true, counter: false })).toBe(true);
    expect(anySlip({ kitchen: false, counter: true })).toBe(true);
  });
});

describe('methodsForPrintedBill', () => {
  const printedFor = (paymentMethod: string) => ({ billPrinted: true, fiscal: { paymentMethod } });

  it('leaves every way of paying open until the bill is printed', () => {
    expect(methodsForPrintedBill(null)).toBeNull();
    expect(methodsForPrintedBill({ billPrinted: false, fiscal: null })).toBeNull();
  });

  it('leaves them open on a bill without tax, where the method changes nothing on the paper', () => {
    expect(methodsForPrintedBill({ billPrinted: true, fiscal: null })).toBeNull();
  });

  it('holds a taxed bill to the way it was printed, letting card and online swap', () => {
    expect(methodsForPrintedBill(printedFor('cash'))).toEqual(['cash']);
    expect(methodsForPrintedBill(printedFor('card'))).toEqual(['card', 'online']);
    expect(methodsForPrintedBill(printedFor('online'))).toEqual(['card', 'online']);
  });

  it('leaves an old split or cheque bill to the server', () => {
    expect(methodsForPrintedBill(printedFor('partial'))).toBeNull();
  });
});

describe('paperError', () => {
  it('explains a store server that is too old to know the counter receipt', () => {
    const old = new ApiError('Cannot POST /restaurant/orders/abc/counter-receipt', 404);
    expect(paperError(old, 'Failed')).toMatch(/older than this app/);
  });

  it('passes on what the server said otherwise', () => {
    expect(paperError(new ApiError('Order not found', 404), 'Failed')).toBe('Order not found');
    expect(paperError(new ApiError('This bill is now 1276.00.', 409), 'Failed')).toBe('This bill is now 1276.00.');
    expect(paperError({}, 'Failed to print the bill')).toBe('Failed to print the bill');
  });
});

describe('billPrintLabel', () => {
  it('tells a counter receipt from the bill and its copies', () => {
    expect(billPrintLabel({ paper: 'counter' })).toBe('Counter receipt printed');
    expect(billPrintLabel({ paper: 'counter', reprint: true, printNumber: 2 })).toBe('Counter receipt reprinted (#2)');
    expect(billPrintLabel({})).toBe('Bill printed');
    expect(billPrintLabel({ reprint: true, printNumber: 3 })).toBe('Bill reprinted (#3)');
    expect(billPrintLabel(null)).toBe('Bill printed');
  });
});

describe('counterPayableRows', () => {
  it('spells out both ways of paying where the tax makes them differ', () => {
    expect(
      counterPayableRows({ total: 900, cash: { rate: 16, tax: 144, total: 1044 }, digital: { rate: 5, tax: 45, total: 945 } }),
    ).toEqual([
      { label: 'Cash (16%)', total: 1044 },
      { label: 'Card / online (5%)', total: 945 },
    ]);
  });

  it('adds nothing where no tax is charged, or the prices already include it', () => {
    expect(counterPayableRows({ total: 900, cash: null, digital: null })).toEqual([]);
    const inside = { rate: 16, tax: 124.14, total: 900 };
    expect(counterPayableRows({ total: 900, cash: inside, digital: { ...inside, rate: 5 } })).toEqual([]);
  });
});
