import { toNumber } from '@/lib/format';
import { paymentMethodLabel } from '@/lib/payment';
import { previewTax, taxRateFor, type TaxPolicy, type TaxPreview } from '@/lib/tax';

/**
 * Reporting to the Punjab Revenue Authority (PRA), as the till sees it.
 *
 * Every helper here answers "nothing to do" while `status.enabled` is false,
 * which is every restaurant the platform admin has not set up.
 */

/** GET /restaurant/fiscal/status */
export interface FiscalStatus {
  enabled: boolean;
  mode: 'off' | 'sandbox' | 'production';
  standardRate?: number;
  digitalRate?: number;
  pricesIncludeTax?: boolean;
  /** Whether PRA's program on the store server answers; null where it cannot be asked. */
  reachable?: boolean | null;
  pending?: number;
  rejected?: number;
  oldestPendingAt?: string | null;
  lastError?: string | null;
}

export const FISCAL_OFF: FiscalStatus = { enabled: false, mode: 'off' };

/** `order.fiscal`: the PRA invoice standing for a bill. */
export interface FiscalBlock {
  status: 'issued' | 'pending' | 'rejected';
  environment: 'sandbox' | 'production';
  number: string | null;
  usin: string;
  pntn: string | null;
  businessName: string | null;
  paymentMethod: string;
  taxRate: number;
  error: string | null;
  verifyUrl: string | null;
  /** Rows of 0 and 1. Present on a single order, not in lists. */
  qr?: string[] | null;
}

const policyOf = (status: FiscalStatus): TaxPolicy => ({
  standardRate: toNumber(status.standardRate),
  digitalRate: toNumber(status.digitalRate),
  pricesIncludeTax: !!status.pricesIncludeTax,
});

/** The tax on the bill on screen, or null when none applies or no method is chosen yet. */
export function fiscalPreview(
  status: FiscalStatus,
  method: string,
  bill: { lines: number[]; discount: number; deliveryCharge: number },
): TaxPreview | null {
  if (!status.enabled || !method) return null;
  return previewTax({ ...bill, method, policy: policyOf(status) });
}

/** PRA has one code for card and wallet, so those two may swap without a new invoice. */
const praMode = (method: string) => (method === 'online' ? 'card' : method);

/**
 * Why a printed bill has to be printed again before it can be marked paid,
 * or null when the paper in the customer's hand is right. The server refuses
 * the payment for the same reasons; this is so the cashier is told first.
 */
export function reprintReason(
  status: FiscalStatus,
  order: { billPrinted?: boolean; fiscal?: FiscalBlock | null } | null | undefined,
  method: string,
  stale: boolean,
): string | null {
  if (!status.enabled || !order?.billPrinted) return null;
  if (!method) return 'Choose how the customer is paying.';
  const fiscal = order.fiscal;
  if (!fiscal) return 'This bill was printed without its PRA invoice. Print it again.';
  if (stale) return 'The order changed after its bill was printed. Print it again before marking it paid.';
  if (praMode(fiscal.paymentMethod) !== praMode(method) || toNumber(fiscal.taxRate) !== taxRateFor(method, policyOf(status))) {
    return `This bill was printed for ${paymentMethodLabel(fiscal.paymentMethod)} at ${toNumber(fiscal.taxRate)}% tax. Print it again for ${paymentMethodLabel(method)}.`;
  }
  return null;
}

/** What to tell the cashier after a bill prints, when PRA has not confirmed it. */
export function fiscalPrintWarning(order: { fiscal?: FiscalBlock | null } | null | undefined): string | null {
  const fiscal = order?.fiscal;
  if (fiscal?.status === 'pending') {
    return 'Printed without a PRA number: PRA is not answering. It will be sent automatically. Reprint later for the copy with the QR code.';
  }
  if (fiscal?.status === 'rejected') {
    return `PRA refused this invoice: ${fiscal.error || 'no reason given'}. Tell your administrator.`;
  }
  return null;
}

/** How long an invoice may wait before the till makes a fuss about it. */
const PATIENCE_MS = 2 * 60_000;

/** The banner on the till, most urgent first. Null when all is well. */
export function fiscalAlert(
  status: FiscalStatus,
  now = Date.now(),
): { tone: 'danger' | 'warning' | 'info'; text: string; retry: boolean } | null {
  if (!status.enabled) return null;
  const pending = toNumber(status.pending);
  const rejected = toNumber(status.rejected);
  const bills = (n: number) => `${n} bill${n === 1 ? '' : 's'}`;

  if (rejected > 0) {
    return {
      tone: 'danger',
      text: `PRA refused ${bills(rejected)}: ${status.lastError || 'no reason given'}. Tell your administrator.`,
      retry: true,
    };
  }
  if (status.reachable === false) {
    return {
      tone: 'danger',
      text: `PRA's program is not running on the store server PC. Bills print without a PRA number until it is started${pending ? ` (${bills(pending)} waiting)` : ''}.`,
      retry: true,
    };
  }
  const waiting = status.oldestPendingAt ? now - new Date(status.oldestPendingAt).getTime() : 0;
  if (pending > 0 && waiting > PATIENCE_MS) {
    return { tone: 'warning', text: `${bills(pending)} not sent to PRA yet. They are retried automatically.`, retry: true };
  }
  if (status.mode === 'sandbox') {
    return { tone: 'info', text: 'PRA test mode: receipts are marked TEST and are not tax invoices.', retry: false };
  }
  return null;
}

/** "Sales tax (16%)", or that it is already inside the prices. */
export function taxLabel(rate: number, inclusive: boolean): string {
  return inclusive ? `Incl. tax (${rate}%)` : `Sales tax (${rate}%)`;
}

/** The words around the PRA invoice, the same on the printed bill and the shared one. */
export function fiscalLines(fiscal: FiscalBlock) {
  return {
    /** Printed above and below: a test receipt must never pass for a real one. */
    test: fiscal.environment === 'sandbox' ? 'TEST - NOT A TAX INVOICE' : null,
    invoiceNo: `Invoice No: ${fiscal.usin}`,
    pending: fiscal.number
      ? null
      : 'PRA invoice number pending. Ask the cashier for a reprint to get the copy with its QR code.',
  };
}
