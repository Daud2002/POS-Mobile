import { FISCAL_OFF, fiscalAlert, fiscalPreview, fiscalPrintWarning, reprintReason, type FiscalBlock, type FiscalStatus } from '../fiscal';

const on: FiscalStatus = {
  enabled: true, mode: 'production', standardRate: 16, digitalRate: 8, pricesIncludeTax: false,
  reachable: true, pending: 0, rejected: 0, oldestPendingAt: null, lastError: null,
};
const block = (o: Partial<FiscalBlock> = {}): FiscalBlock => ({
  status: 'issued', environment: 'production', number: '9000', usin: 'ORD-1', pntn: 'P1', businessName: null,
  paymentMethod: 'cash', taxRate: 16, error: null, verifyUrl: 'https://x', ...o,
});
const bill = { lines: [1000], discount: 0, deliveryCharge: 0 };

describe('a restaurant that does not report to PRA', () => {
  it('is left entirely alone', () => {
    expect(fiscalPreview(FISCAL_OFF, 'cash', bill)).toBeNull();
    expect(reprintReason(FISCAL_OFF, { billPrinted: true, fiscal: null }, 'card', true)).toBeNull();
    expect(fiscalAlert(FISCAL_OFF)).toBeNull();
    expect(fiscalPrintWarning({ fiscal: null })).toBeNull();
  });
});

describe('fiscalPreview', () => {
  it('has no figure until the payment method is chosen', () => {
    expect(fiscalPreview(on, '', bill)).toBeNull();
    expect(fiscalPreview(on, 'card', bill)).toEqual({ rate: 8, tax: 80, total: 1080 });
  });
});

describe('reprintReason', () => {
  const printed = { billPrinted: true, fiscal: block() };

  it('is quiet while the paper is right, or before there is any', () => {
    expect(reprintReason(on, printed, 'cash', false)).toBeNull();
    expect(reprintReason(on, { billPrinted: false, fiscal: null }, 'card', false)).toBeNull();
  });

  it('asks for a reprint when the customer pays another way', () => {
    expect(reprintReason(on, printed, 'card', false)).toMatch(/printed for Cash at 16% tax.*again for Card/);
    expect(reprintReason(on, printed, 'partial', false)).not.toBeNull();
  });

  it('lets card and wallet swap', () => {
    const card = { billPrinted: true, fiscal: block({ paymentMethod: 'card', taxRate: 8 }) };
    expect(reprintReason(on, card, 'online', false)).toBeNull();
  });

  it('asks for one after the dishes change, or when PRA was switched on mid-order', () => {
    expect(reprintReason(on, printed, 'cash', true)).toMatch(/changed after/);
    expect(reprintReason(on, { billPrinted: true, fiscal: null }, 'cash', false)).toMatch(/without its PRA invoice/);
  });
});

describe('fiscalAlert', () => {
  const now = new Date('2026-12-16T12:00:00Z').getTime();

  it('says nothing when all is well, or an invoice has only just been sent', () => {
    expect(fiscalAlert(on, now)).toBeNull();
    expect(fiscalAlert({ ...on, pending: 1, oldestPendingAt: '2026-12-16T11:59:30Z' }, now)).toBeNull();
  });

  it('puts a refusal before everything else', () => {
    expect(fiscalAlert({ ...on, rejected: 2, reachable: false, lastError: 'Invalid PCT' }, now)).toMatchObject({
      tone: 'danger',
      text: expect.stringMatching(/refused 2 bills: Invalid PCT/),
    });
  });

  it('warns about PRA’s program and about old invoices', () => {
    expect(fiscalAlert({ ...on, reachable: false }, now)?.text).toMatch(/not running/);
    expect(fiscalAlert({ ...on, reachable: null, pending: 3, oldestPendingAt: '2026-12-16T11:00:00Z' }, now)?.text).toMatch(/3 bills not sent/);
  });

  it('never lets test mode pass for the real thing', () => {
    expect(fiscalAlert({ ...on, mode: 'sandbox' }, now)).toMatchObject({ tone: 'info', text: expect.stringMatching(/not tax invoices/) });
  });
});

describe('fiscalPrintWarning', () => {
  it('speaks up only when PRA has not confirmed the bill', () => {
    expect(fiscalPrintWarning({ fiscal: block() })).toBeNull();
    expect(fiscalPrintWarning({ fiscal: block({ status: 'pending', number: null }) })).toMatch(/without a PRA number/);
    expect(fiscalPrintWarning({ fiscal: block({ status: 'rejected', error: 'Bad code' }) })).toMatch(/Bad code/);
  });
});
