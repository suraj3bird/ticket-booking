import { DEFAULT_EVENT_ID, createBookingRequestSchema } from '@ticket-booking/shared';
import { describe, expect, it } from 'vitest';

function parse(items: unknown): boolean {
  return createBookingRequestSchema.safeParse({ eventId: DEFAULT_EVENT_ID, items }).success;
}

describe('createBookingRequestSchema', () => {
  it('accepts one entry per tier, up to 10 tickets in total', () => {
    expect(
      parse([
        { tier: 'VIP', qty: 1 },
        { tier: 'FRONT_ROW', qty: 4 },
        { tier: 'GA', qty: 5 },
      ]),
    ).toBe(true);
    expect(parse([{ tier: 'GA', qty: 10 }])).toBe(true);
  });

  it.each([
    ['no items', []],
    ['qty 0', [{ tier: 'GA', qty: 0 }]],
    ['qty 11', [{ tier: 'GA', qty: 11 }]],
    [
      '11 tickets across tiers',
      [
        { tier: 'VIP', qty: 5 },
        { tier: 'GA', qty: 6 },
      ],
    ],
    ['a fractional qty', [{ tier: 'GA', qty: 1.5 }]],
    ['an unknown tier', [{ tier: 'BALCONY', qty: 1 }]],
    [
      'the same tier twice',
      [
        { tier: 'GA', qty: 2 },
        { tier: 'GA', qty: 3 },
      ],
    ],
  ])('rejects %s', (_, items) => {
    expect(parse(items)).toBe(false);
  });

  it('rejects an event id that is not a UUID', () => {
    const result = createBookingRequestSchema.safeParse({
      eventId: 'summer',
      items: [{ tier: 'GA', qty: 1 }],
    });

    expect(result.success).toBe(false);
  });
});
