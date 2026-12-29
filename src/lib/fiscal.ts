import { toNumber } from '@/lib/format';
import { previewTax, type TaxPolicy, type TaxPreview } from '@/lib/tax';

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
  /** PRA may or may not have these: somebody has to look. Absent from an older server. */
  unclear?: number;
  oldestPendingAt?: string | null;
  lastError?: string | null;
}

export const FISCAL_OFF: FiscalStatus = { enabled: false, mode: 'off' };

/** `order.fiscal`: the PRA invoice standing for a bill. */
export interface FiscalBlock {
  /** 'unclear': it was sent and PRA's answer got lost, so PRA may have it. */
  status: 'issued' | 'pending' | 'unclear' | 'rejected';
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

/** `order.fiscalState`: where a bill stands with PRA, cancelled orders included. */
export type FiscalState = FiscalBlock['status'] | 'cancelled' | 'cancelling';

/** GET /restaurant/fiscal/drafts: a bill PRA has not confirmed. */
export interface FiscalDraft {
  id: string;
  orderId: string;
  orderNumber: string | null;
  orderSequence: number | null;
  tableName: string | null;
  /** 'credit' cancels a bill PRA already has. */
  type: 'sale' | 'credit';
  status: 'pending' | 'unclear' | 'rejected';
  /** The bill number PRA knows it by. */
  usin: string;
  refUsin: string | null;
  total: number;
  tax: number;
  taxRate: number;
  paymentMethod: string;
  createdAt: string;
  error: string | null;
  /** The bill was changed or cancelled after this was sent. */
  replaced: boolean;
  /** A cancellation that cannot go until the bill it cancels is settled. */
  waiting: boolean;
}

/** POST /restaurant/fiscal/invoices/:id/send */
export interface FiscalSendResult {
  /** 'closed': the bill was replaced and PRA never had it, so nothing is left to send. */
  outcome: 'issued' | 'rejected' | 'unsent' | 'unclear' | 'skipped' | 'closed';
  status: FiscalStatus;
}

/** Where a restaurant looks a bill up, after signing in: IMS Fiscal Report. The older reg.pra site only has bills up to August 2024. */
export const PRA_PORTAL_URL = 'https://e.pra.punjab.gov.pk';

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

/** What to tell the cashier after a bill prints, when PRA has not confirmed it. */
export function fiscalPrintWarning(order: { fiscal?: FiscalBlock | null } | null | undefined): string | null {
  const fiscal = order?.fiscal;
  if (fiscal?.status === 'pending') {
    return 'Printed without a PRA number: PRA is not answering. It will be sent automatically. Reprint later for the copy with the QR code.';
  }
  if (fiscal?.status === 'unclear') {
    return "Printed without a PRA number: PRA's answer was lost, so it may already have this bill. Check it under Orders → PRA drafts.";
  }
  if (fiscal?.status === 'rejected') {
    return `PRA refused this invoice: ${reason(fiscal.error)}. Tell your administrator.`;
  }
  return null;
}

/** PRA ends some of its messages with a full stop, and the sentence around them has its own. */
const reason = (error: string | null | undefined) => error?.replace(/\.$/, '') || 'no reason given';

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
  const unclear = toNumber(status.unclear);
  const bills = (n: number) => `${n} bill${n === 1 ? '' : 's'}`;

  if (rejected > 0) {
    return {
      tone: 'danger',
      text: `PRA refused ${bills(rejected)}: ${reason(status.lastError)}. Tell your administrator.`,
      retry: true,
    };
  }
  if (status.reachable === false) {
    return {
      tone: 'danger',
      text: `PRA's program is not running on the store server PC. Bills cannot be printed until it is started${pending ? ` (${bills(pending)} waiting)` : ''}.`,
      retry: true,
    };
  }
  if (unclear > 0) {
    return {
      tone: 'danger',
      text: `PRA may or may not have ${bills(unclear)}: its answer was lost. Someone has to check, under Orders → PRA drafts.`,
      retry: false,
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

/** A name with its case, spacing, punctuation and any leading "M/S" taken off, for comparing. */
const bareName = (name: string) =>
  name
    .toLowerCase()
    .replace(/^\s*m\s*[/.]\s*s\b\.?/, '')
    .replace(/[^a-z0-9]+/g, '');

/**
 * The PRA-registered name to print under the shop's own name, or null when
 * that would only say the same thing twice ("Snack Fuel", then
 * "M/S Snack Fuel"). It still prints where the registered name is really
 * another one, such as a company that trades under the shop's name.
 */
export function registeredNameToPrint(
  registered: string | null | undefined,
  storeName: string | null | undefined,
): string | null {
  const name = registered?.trim();
  if (!name) return null;
  return storeName && bareName(name) === bareName(storeName) ? null : name;
}

/** The words around the PRA invoice, the same on the printed bill and the shared one. */
export function fiscalLines(fiscal: FiscalBlock, orderNo?: string | null) {
  return {
    /** Printed above and below: a test receipt must never pass for a real one. */
    test: fiscal.environment === 'sandbox' ? 'TEST - NOT A TAX INVOICE' : null,
    /**
     * Our own number for a bill of an OLDER order, where "Order No" at the
     * top is the daily number and PRA filed the bill under another. Null for
     * every order with a running number: there "Order No" is that number.
     * Labelled "Bill No", because "Invoice No" is PRA's number below.
     */
    billNo: orderNo && fiscal.usin === orderNo ? null : `Bill No: ${fiscal.usin}`,
    /** The label over PRA's invoice number (the owner's wording, 2026-12-29). */
    numberLabel: 'Invoice No:',
    pending: fiscal.number
      ? null
      : 'PRA invoice number pending. Ask the cashier for a reprint to get the copy with its QR code.',
  };
}

/** How many bills the "PRA drafts" list holds. */
export const fiscalDraftCount = (status: FiscalStatus) =>
  toNumber(status.pending) + toNumber(status.unclear) + toNumber(status.rejected);

export interface FiscalLabel {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'muted';
}

const STATE_LABELS: Record<FiscalState, FiscalLabel> = {
  issued: { label: 'Sent to PRA', tone: 'success' },
  pending: { label: 'Not sent yet', tone: 'warning' },
  unclear: { label: 'Check at PRA', tone: 'danger' },
  rejected: { label: 'Refused by PRA', tone: 'danger' },
  cancelled: { label: 'Cancelled at PRA', tone: 'muted' },
  cancelling: { label: 'Cancellation not sent', tone: 'warning' },
};

/** The PRA status of one bill, for the order lists. Null where there is nothing to report. */
export function fiscalStateLabel(
  status: FiscalStatus,
  order: {
    orderStatus?: string;
    billPrinted?: boolean;
    fiscal?: FiscalBlock | null;
    fiscalState?: FiscalState | null;
  },
): FiscalLabel | null {
  // An older server sends no fiscalState.
  const state = order.fiscalState ?? order.fiscal?.status;
  if (state) {
    const known = STATE_LABELS[state] ?? STATE_LABELS.pending;
    return state === 'issued' && order.fiscal?.environment === 'sandbox' ? { ...known, label: 'Sent (test)' } : known;
  }
  if (!status.enabled || order.orderStatus === 'draft' || order.orderStatus === 'cancelled') return null;
  return order.billPrinted || order.orderStatus === 'completed'
    ? { label: 'Not reported', tone: 'muted' }
    : { label: 'Bill not printed', tone: 'muted' };
}

/** What a row on the "PRA drafts" list is waiting for, and what to do about it. */
export function fiscalDraftHelp(draft: FiscalDraft): string {
  if (draft.waiting) return `Goes to PRA by itself once bill ${draft.refUsin} is settled.`;
  if (draft.status === 'unclear') {
    return `It was sent, but PRA's answer was lost. Look for bill ${draft.usin} in PRA's IMS Fiscal Report.`;
  }
  if (draft.status === 'rejected') return `PRA refused it: ${reason(draft.error)}`;
  return draft.error ? `${reason(draft.error)}. It is sent again automatically.` : 'It is sent automatically.';
}

/** What to tell the person after "Send", and whether it is good news. */
export function fiscalSendMessage(outcome: FiscalSendResult['outcome']): { ok: boolean; text: string } {
  switch (outcome) {
    case 'issued':
      return { ok: true, text: 'PRA has this bill now' };
    case 'closed':
      return { ok: true, text: 'Closed: this bill was replaced, so there is nothing left to send' };
    case 'rejected':
      return { ok: false, text: 'PRA refused this bill. The reason is on the list.' };
    case 'unclear':
      return { ok: false, text: "PRA's answer was lost again. Check at PRA before sending it once more." };
    case 'skipped':
      return { ok: false, text: 'This bill is being sent already. Look again in a moment.' };
    default:
      return { ok: false, text: 'PRA could not be reached. The bill is sent automatically when it answers.' };
  }
}
