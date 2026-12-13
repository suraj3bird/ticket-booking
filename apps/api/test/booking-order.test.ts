import { DEFAULT_EVENT_ID, type CreateBookingRequest } from '@ticket-booking/shared';
import { describe, expect, it } from 'vitest';
import { ValidationError } from '../src/errors.js';
import {
  buildOrderLines,
  hashRequest,
  orderTotalCents,
  type PricedTier,
} from '../src/modules/booking/booking.order.js';

const TIERS: PricedTier[] = [
  { id: '1', code: 'VIP', priceCents: 10000 },
  { id: '2', code: 'FRONT_ROW', priceCents: 5000 },
  { id: '3', code: 'GA', priceCents: 1000 },
];

function request(items: CreateBookingRequest['items']): CreateBookingRequest {
  return { eventId: DEFAULT_EVENT_ID, items };
}

describe('hashRequest', () => {
  it('ignores the order items are listed in', () => {
    const a = request([
      { tier: 'GA', qty: 2 },
      { tier: 'VIP', qty: 1 },
    ]);
    const b = request([
      { tier: 'VIP', qty: 1 },
      { tier: 'GA', qty: 2 },
    ]);

    expect(hashRequest(a)).toBe(hashRequest(b));
  });

  it('changes when a quantity or the event changes', () => {
    const base = request([{ tier: 'GA', qty: 2 }]);

    expect(hashRequest(request([{ tier: 'GA', qty: 3 }]))).not.toBe(hashRequest(base));
    expect(hashRequest({ ...base, eventId: '00000000-0000-4000-8000-000000000000' })).not.toBe(
      hashRequest(base),
    );
  });
});

describe('buildOrderLines', () => {
  it('returns lines in tier id order with server-side prices', () => {
    const lines = buildOrderLines(
      TIERS,
      request([
        { tier: 'GA', qty: 3 },
        { tier: 'VIP', qty: 2 },
      ]),
    );

    expect(lines).toEqual([
      { tierId: '1', tier: 'VIP', qty: 2, unitPriceCents: 10000 },
      { tierId: '3', tier: 'GA', qty: 3, unitPriceCents: 1000 },
    ]);
  });

  it('rejects a tier the event does not sell', () => {
    const vipAndGaOnly = TIERS.filter((tier) => tier.code !== 'FRONT_ROW');

    expect(() => buildOrderLines(vipAndGaOnly, request([{ tier: 'FRONT_ROW', qty: 1 }]))).toThrow(
      ValidationError,
    );
  });
});

describe('orderTotalCents', () => {
  it('sums qty times unit price in integer cents', () => {
    const lines = buildOrderLines(
      TIERS,
      request([
        { tier: 'VIP', qty: 2 },
        { tier: 'FRONT_ROW', qty: 1 },
        { tier: 'GA', qty: 3 },
      ]),
    );

    expect(orderTotalCents(lines)).toBe(2 * 10000 + 5000 + 3 * 1000);
  });
});
