import { previewTax, type TaxPolicy } from '../tax';

const policy: TaxPolicy = { standardRate: 16, digitalRate: 8, pricesIncludeTax: false };
const included: TaxPolicy = { ...policy, pricesIncludeTax: true };

const preview = (lines: number[], method: string, o: Partial<Parameters<typeof previewTax>[0]> = {}) =>
  previewTax({ lines, method, discount: 0, deliveryCharge: 0, policy, ...o });

/** The same cases as Backend/src/common/tax.spec.ts. If one changes, so must the other. */
describe('previewTax', () => {
  it('charges 16% on cash and 8% on card or wallet', () => {
    expect(preview([1000], 'cash')).toEqual({ rate: 16, tax: 160, total: 1160 });
    expect(preview([1000], 'card')).toEqual({ rate: 8, tax: 80, total: 1080 });
    expect(preview([1000], 'online').total).toBe(1080);
  });

  it('charges a split payment the standard rate', () => {
    expect(preview([1000], 'partial').total).toBe(1160);
  });

  it('charges the tax after the discount', () => {
    expect(preview([1000], 'cash', { discount: 100 })).toEqual({ rate: 16, tax: 144, total: 1044 });
  });

  it('taxes the delivery charge', () => {
    expect(preview([1000], 'cash', { discount: 100, deliveryCharge: 200 })).toEqual({ rate: 16, tax: 176, total: 1276 });
  });

  it('leaves the total alone when prices include the tax', () => {
    expect(preview([1160], 'cash', { policy: included })).toEqual({ rate: 16, tax: 160, total: 1160 });
    expect(preview([1160], 'card', { policy: included })).toEqual({ rate: 8, tax: 85.93, total: 1160 });
  });

  it('rounds line by line, as the server does', () => {
    // Three lines of 33.33: 5.33 each, not 16.00 on the sum.
    expect(preview([33.33, 33.33, 33.33], 'cash').tax).toBe(15.99);
  });

  it('handles a free bill', () => {
    expect(preview([500], 'cash', { discount: 500 })).toEqual({ rate: 16, tax: 0, total: 0 });
  });
});
