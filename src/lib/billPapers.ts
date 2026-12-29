import { ApiError } from '@/api/client';
import type { CounterReceiptFigures } from '@/api/types';

/**
 * The papers a till prints for an order, and the three steps of a sale
 * (since 2026-12-29).
 *
 * 1. Two tick boxes sit above the print button: KITCHEN RECEIPT (the dishes
 *    for the kitchen, no prices) and COUNTER RECEIPT (dishes, prices and the
 *    amount without sales tax). Ticked, the button prints those and the
 *    order stays open: nothing is paid, nothing goes to PRA, and the order
 *    can still change.
 * 2. With neither ticked the button prints the customer's BILL, with its PRA
 *    invoice. From then on the order is locked: no dish, discount, charge or
 *    payment method can change. Only a copy can be printed.
 * 3. MARK AS PAID takes the money and the tip, and the order leaves the till.
 *
 * Mirrors POS-Frontend/src/lib/billPapers.ts.
 */
export interface Slips {
  kitchen: boolean;
  counter: boolean;
}

export const NO_SLIPS: Slips = { kitchen: false, counter: false };

export const anySlip = (slips: Slips) => slips.kitchen || slips.counter;

/**
 * The ways a printed bill may be paid, or null when any will do.
 *
 * Where the restaurant reports to PRA the bill was taxed for one way of
 * paying, and a printed bill cannot change: one printed for cash is paid in
 * cash. Card and online are the same to PRA, so those two may swap.
 */
export function methodsForPrintedBill(
  order: { billPrinted?: boolean | null; fiscal?: { paymentMethod?: string | null } | null } | null | undefined,
): string[] | null {
  const printedFor = order?.billPrinted ? order.fiscal?.paymentMethod : null;
  if (printedFor === 'cash') return ['cash'];
  if (printedFor === 'card' || printedFor === 'online') return ['card', 'online'];
  return null;
}

/**
 * What to tell the cashier when a receipt or the bill could not be made. A
 * store server from before the counter receipt has no route for it, and says
 * so in words only a developer would understand.
 */
export function paperError(error: unknown, fallback: string): string {
  const message = (error as { message?: string } | null)?.message;
  if (error instanceof ApiError && error.status === 404 && /^Cannot (POST|GET) /.test(message ?? '')) {
    return 'The store server is older than this app. Update the store server, then print again.';
  }
  return message || fallback;
}

/**
 * A 'bill_printed' row of an order's history, in words: a counter receipt,
 * the bill, or a copy of it.
 */
export function billPrintLabel(
  payload: { paper?: 'counter'; reprint?: boolean; printNumber?: number } | null | undefined,
): string {
  const number = `(#${payload?.printNumber ?? '?'})`;
  if (payload?.paper === 'counter') {
    return payload.reprint ? `Counter receipt reprinted ${number}` : 'Counter receipt printed';
  }
  return payload?.reprint ? `Bill reprinted ${number}` : 'Bill printed';
}

/**
 * The "with sales tax" rows of a counter receipt: what the amount comes to
 * each way of paying. Empty where no tax is charged, and where the menu
 * prices already include it, since the customer then pays the amount shown.
 */
export function counterPayableRows(counter: CounterReceiptFigures): { label: string; total: number }[] {
  const { cash, digital, total } = counter;
  if (!cash || !digital) return [];
  const same = (n: number) => Math.abs(n - total) < 0.005;
  if (same(cash.total) && same(digital.total)) return [];
  return [
    { label: `Cash (${cash.rate}%)`, total: cash.total },
    { label: `Card / online (${digital.rate}%)`, total: digital.total },
  ];
}

/** Printed under a counter receipt, so nobody takes it for the bill. */
export const COUNTER_RECEIPT_NOTE = 'Not the final bill';
