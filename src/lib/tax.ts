import { round2, toNumber } from '@/lib/format';

/**
 * Sales tax on a restaurant bill, for the live preview only.
 *
 * The same arithmetic as Backend/src/common/tax.ts (and POS-Frontend's copy);
 * the server works out the figure that is stored, printed and reported. Change
 * all three together — tax.test.ts holds the cases the server is tested with.
 */

export interface TaxPolicy {
  standardRate: number;
  digitalRate: number;
  /** Menu prices already contain the tax, so the customer pays the menu price. */
  pricesIncludeTax: boolean;
}

/** Only a bill paid entirely by card, wallet or QR gets the lower rate. */
export function taxRateFor(method: string, policy: TaxPolicy): number {
  return method === 'card' || method === 'online' ? policy.digitalRate : policy.standardRate;
}

const paisa = (n: number) => Math.round(toNumber(n) * 100);

/** Shares a discount over the lines in proportion, in whole paisa, adding up exactly. */
function spread(discount: number, amounts: number[]): number[] {
  const sum = amounts.reduce((a, b) => a + b, 0);
  if (sum <= 0 || discount <= 0) return amounts.map(() => 0);
  const last = amounts.reduce((at, a, i) => (a > 0 ? i : at), 0);
  let seen = 0;
  let given = 0;
  return amounts.map((amount, i) => {
    seen += amount;
    const upTo = i >= last ? discount : Math.floor((seen * discount) / sum);
    const share = upTo - given;
    given = upTo;
    return share;
  });
}

function taxOf(netPaisa: number, rate: number, inclusive: boolean): number {
  const net = netPaisa / 100;
  return inclusive ? round2(net - round2(net / (1 + rate / 100))) : round2((net * rate) / 100);
}

export interface TaxPreview {
  rate: number;
  tax: number;
  /** What the customer pays. */
  total: number;
}

/** The tax and total of a bill as it stands on screen. */
export function previewTax(input: {
  /** Each line's menu price × quantity. */
  lines: number[];
  discount: number;
  deliveryCharge: number;
  method: string;
  policy: TaxPolicy;
}): TaxPreview {
  const rate = taxRateFor(input.method, input.policy);
  const inclusive = input.policy.pricesIncludeTax;
  const gross = input.lines.map(paisa);
  const shares = spread(paisa(input.discount), gross);
  const net = [...gross.map((g, i) => g - shares[i]), Math.max(paisa(input.deliveryCharge), 0)];

  const tax = round2(net.reduce((sum, n) => sum + taxOf(n, rate, inclusive), 0));
  const before = net.reduce((sum, n) => sum + n, 0) / 100;
  return { rate, tax, total: round2(inclusive ? before : before + tax) };
}
