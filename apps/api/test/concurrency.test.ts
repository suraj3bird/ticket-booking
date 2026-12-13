import type { BookingResponse } from '@ticket-booking/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { countStatuses, limitStock, reserve } from './helpers/bookings.js';
import { closeTestEnv, createTestEnv, resetDatabase, type TestEnv } from './helpers/test-env.js';

describe('reserve under concurrency', () => {
  let env: TestEnv;

  beforeAll(() => {
    env = createTestEnv();
  });
  beforeEach(() => resetDatabase(env.pool));
  afterAll(() => closeTestEnv(env));

  it('sells each of 10 tickets once when 200 users race for them', async () => {
    await limitStock(env.pool, 'GA', 10);

    const responses = await Promise.all(
      Array.from({ length: 200 }, () => reserve(env.app, { items: [{ tier: 'GA', qty: 1 }] })),
    );

    expect(countStatuses(responses)).toEqual({ 201: 10, 409: 190 });
    const winners = responses.filter((res) => res.statusCode === 201);
    const winnerIds = new Set(winners.map((res) => res.json<BookingResponse>().id));
    expect(winnerIds.size).toBe(10);

    const { rows } = await env.pool.query<{ bookingId: string; tickets: number }>(
      `SELECT booking_id AS "bookingId", count(*)::int AS tickets
       FROM tickets WHERE status = 'HELD' GROUP BY booking_id`,
    );
    expect(rows).toHaveLength(10);
    expect(rows.every((row) => row.tickets === 1 && winnerIds.has(row.bookingId))).toBe(true);

    // Losers rolled back completely: no booking rows left behind.
    const bookings = await env.pool.query('SELECT 1 FROM bookings');
    expect(bookings.rowCount).toBe(10);
  });

  it('locks tiers in id order, so multi-tier orders never strand each other', async () => {
    await limitStock(env.pool, 'VIP', 5);
    await limitStock(env.pool, 'GA', 5);

    // Half list GA first. The service still locks VIP first, so only transactions
    // holding a VIP ticket go on to lock GA, and exactly 5 orders complete.
    const responses = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        reserve(env.app, {
          items:
            i % 2 === 0
              ? [
                  { tier: 'VIP', qty: 1 },
                  { tier: 'GA', qty: 1 },
                ]
              : [
                  { tier: 'GA', qty: 1 },
                  { tier: 'VIP', qty: 1 },
                ],
        }),
      ),
    );

    expect(countStatuses(responses)).toEqual({ 201: 5, 409: 15 });
    const { rows } = await env.pool.query<{ tickets: number }>(
      `SELECT count(*)::int AS tickets FROM tickets WHERE status = 'HELD' GROUP BY booking_id`,
    );
    expect(rows).toEqual(Array.from({ length: 5 }, () => ({ tickets: 2 })));
  });
});
