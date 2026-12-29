import {
  FISCAL_OFF, fiscalAlert, fiscalDraftCount, fiscalDraftHelp, fiscalPreview, fiscalPrintWarning, fiscalSendMessage,
  fiscalStateLabel, registeredNameToPrint, type FiscalBlock, type FiscalDraft, type FiscalStatus,
} from '../fiscal';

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
    expect(fiscalAlert(FISCAL_OFF)).toBeNull();
    expect(fiscalPrintWarning({ fiscal: null })).toBeNull();
    expect(fiscalStateLabel(FISCAL_OFF, { orderStatus: 'completed', billPrinted: true, fiscal: null })).toBeNull();
    expect(fiscalDraftCount(FISCAL_OFF)).toBe(0);
  });
});

describe('fiscalPreview', () => {
  it('has no figure until the payment method is chosen', () => {
    expect(fiscalPreview(on, '', bill)).toBeNull();
    expect(fiscalPreview(on, 'card', bill)).toEqual({ rate: 8, tax: 80, total: 1080 });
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

  it('sends the cashier to the list when PRA may have a bill, and offers no "Send now"', () => {
    expect(fiscalAlert({ ...on, unclear: 2, pending: 1, oldestPendingAt: '2026-12-16T11:00:00Z' }, now)).toMatchObject({
      tone: 'danger',
      text: expect.stringMatching(/may or may not have 2 bills.*PRA drafts/),
      retry: false,
    });
  });

  it('never lets test mode pass for the real thing', () => {
    expect(fiscalAlert({ ...on, mode: 'sandbox' }, now)).toMatchObject({ tone: 'info', text: expect.stringMatching(/not tax invoices/) });
  });
});

describe('fiscalPrintWarning', () => {
  it('speaks up only when PRA has not confirmed the bill', () => {
    expect(fiscalPrintWarning({ fiscal: block() })).toBeNull();
    expect(fiscalPrintWarning({ fiscal: block({ status: 'pending', number: null }) })).toMatch(/without a PRA number/);
    const unclear = fiscalPrintWarning({ fiscal: block({ status: 'unclear', number: null }) });
    expect(unclear).toMatch(/may already have this bill.*PRA drafts/);
    expect(unclear).not.toMatch(/automatically/);
    expect(fiscalPrintWarning({ fiscal: block({ status: 'rejected', error: 'Bad code' }) })).toMatch(/Bad code/);
  });
});

describe('fiscalStateLabel', () => {
  const label = (order: Parameters<typeof fiscalStateLabel>[1], status = on) => fiscalStateLabel(status, order)?.label;

  it('gives every bill its PRA status', () => {
    expect(label({ fiscalState: 'issued', fiscal: block() })).toBe('Sent to PRA');
    expect(label({ fiscalState: 'pending' })).toBe('Not sent yet');
    expect(label({ fiscalState: 'unclear' })).toBe('Check at PRA');
    expect(label({ fiscalState: 'rejected' })).toBe('Refused by PRA');
    expect(label({ fiscalState: 'cancelled', orderStatus: 'cancelled' })).toBe('Cancelled at PRA');
    expect(label({ fiscalState: 'cancelling', orderStatus: 'cancelled' })).toBe('Cancellation not sent');
  });

  it('never shows a test invoice as a real one', () => {
    expect(label({ fiscalState: 'issued', fiscal: block({ environment: 'sandbox' }) })).toBe('Sent (test)');
  });

  it('tells a bill that is not printed yet from one that was never reported', () => {
    expect(label({ orderStatus: 'preparing', billPrinted: false })).toBe('Bill not printed');
    expect(label({ orderStatus: 'completed', billPrinted: true })).toBe('Not reported');
    expect(label({ orderStatus: 'draft' })).toBeUndefined();
    expect(label({ orderStatus: 'cancelled' })).toBeUndefined();
  });

  it('reads an older server, and shows old bills after reporting is switched off', () => {
    expect(label({ fiscal: block({ status: 'rejected' }) })).toBe('Refused by PRA');
    expect(label({ fiscalState: 'issued', fiscal: block() }, FISCAL_OFF)).toBe('Sent to PRA');
  });
});

describe('the PRA drafts list', () => {
  const draft = (o: Partial<FiscalDraft> = {}): FiscalDraft => ({
    id: 'i', orderId: 'o', orderNumber: 'ORD-1', orderSequence: 1, tableName: null, type: 'sale', status: 'unclear',
    usin: 'ORD-1', refUsin: null, total: 1160, tax: 160, taxRate: 16, paymentMethod: 'cash',
    createdAt: '2026-12-16T11:00:00Z', error: "PRA's answer did not arrive", replaced: false, waiting: false, ...o,
  });

  it('says what each bill is waiting for', () => {
    expect(fiscalDraftHelp(draft())).toMatch(/Look for bill ORD-1 in PRA's IMS Fiscal Report/);
    expect(fiscalDraftHelp(draft({ status: 'rejected', error: 'Bad code' }))).toBe('PRA refused it: Bad code');
    expect(fiscalDraftHelp(draft({ status: 'pending', error: 'PRA could not be reached' }))).toMatch(/sent again automatically/);
    expect(fiscalDraftHelp(draft({ status: 'pending', type: 'credit', refUsin: 'ORD-1', waiting: true }))).toMatch(/once bill ORD-1 is settled/);
  });

  it('counts everything not confirmed, and never calls a failed send a success', () => {
    expect(fiscalDraftCount({ ...on, pending: 1, unclear: 2, rejected: 3 })).toBe(6);
    expect((['issued', 'closed', 'rejected', 'unsent', 'unclear', 'skipped'] as const).filter((o) => fiscalSendMessage(o).ok)).toEqual([
      'issued',
      'closed',
    ]);
  });
});

describe('registeredNameToPrint', () => {
  it("does not say the shop's name twice", () => {
    expect(registeredNameToPrint('M/S Snack Fuel', 'Snack Fuel')).toBeNull();
    expect(registeredNameToPrint('m/s. snack  fuel', 'Snack Fuel')).toBeNull();
    expect(registeredNameToPrint('SNACK FUEL', 'Snack Fuel')).toBeNull();
    expect(registeredNameToPrint('', 'Snack Fuel')).toBeNull();
    expect(registeredNameToPrint(null, 'Snack Fuel')).toBeNull();
  });

  it('prints a registered name that really is another one', () => {
    expect(registeredNameToPrint('Snack Fuel Foods (Pvt) Ltd', 'Snack Fuel')).toBe('Snack Fuel Foods (Pvt) Ltd');
    expect(registeredNameToPrint(' M/S Mir Traders ', 'Snack Fuel')).toBe('M/S Mir Traders');
    expect(registeredNameToPrint('M/S Snack Fuel', null)).toBe('M/S Snack Fuel');
  });
});
