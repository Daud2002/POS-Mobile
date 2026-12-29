import { isRunningOrderNumber, orderLabel, orderNumberOnPaper, orderTypeLabel, serviceLabel } from '../orderLabel';

describe('serviceLabel', () => {
  it('reads a table order off its lines', () => {
    expect(serviceLabel('dine_in', [{ isParcel: false }])).toBe('DINE-IN');
    expect(serviceLabel('dine_out', [{ isParcel: true }, { isParcel: false }])).toBe(
      'DINE-IN + PARCEL',
    );
    expect(serviceLabel('dine_out', [{ isParcel: true }, { isParcel: true }])).toBe('PARCEL');
  });

  it('trusts the lines over a stale stored type', () => {
    expect(serviceLabel('dine_out', [{ isParcel: false }])).toBe('DINE-IN');
    expect(serviceLabel('dine_in', [{ isParcel: true }])).toBe('PARCEL');
  });

  it('keeps takeaway and delivery, and prints nothing for no type', () => {
    expect(serviceLabel('takeaway', [])).toBe('TAKEAWAY');
    expect(serviceLabel('delivery', [{ isParcel: true }])).toBe('DELIVERY');
    expect(serviceLabel('none', [])).toBe('');
    expect(serviceLabel(undefined, [])).toBe('');
  });

  it('never calls anything dine-out', () => {
    expect(orderTypeLabel('dine_out')).toBe('Parcel');
  });
});

describe('the one order number', () => {
  const running = { orderNumber: 'ORD-0042', orderSequence: 42 };
  const random = { orderNumber: 'ORD-48213907', orderSequence: 7 };

  it('knows a running number from the older kinds', () => {
    expect(['ORD-0001', 'ORD-9999', 'ORD-10000', 'ORD-9999999'].every(isRunningOrderNumber)).toBe(true);
    expect(
      ['ORD-48213907', 'ORD-1797768165161-37BA', 'ORD-0042-C', 'ORD-42', '', null, undefined].some(isRunningOrderNumber),
    ).toBe(false);
  });

  it('labels an order by it everywhere, and older orders as they always were', () => {
    expect(orderLabel(running)).toBe('ORD-0042');
    expect(orderLabel(random)).toBe('#7');
    expect(orderLabel({ orderNumber: 'ORD-1586-ab' })).toBe('#1586');
    expect(orderLabel({})).toBe('#—');
  });

  it('prints it after "Order No:", and an older order\'s daily number', () => {
    expect(orderNumberOnPaper(running, 'x')).toBe('ORD-0042');
    expect(orderNumberOnPaper(random, 'x')).toBe('7');
    expect(orderNumberOnPaper({ orderNumber: 'ORD-1586-ab' }, '1586')).toBe('1586');
  });
});
