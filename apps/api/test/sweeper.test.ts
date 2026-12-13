import type { BookingResponse } from '@ticket-booking/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { releaseExpiredHolds } from '../src/jobs/release-expired-holds.js';
import {
  bookingStatus,
  expireHold,
  limitStock,
  reserve,
  ticketStatuses,
} from './helpers/bookings.js';
import { closeTestEnv, createTestEnv, resetDatabase, type TestEnv } from './helpers/test-env.js';

describe('releaseExpiredHolds', () => {
  let env: TestEnv;

  beforeAll(() => {
    env = createTestEnv();
  });
  beforeEach(() => resetDatabase(env.pool));
  afterAll(() => closeTestEnv(env));

  async function reserveTwoVip(userId: string): Promise<BookingResponse> {
    const res = await reserve(env.app, { userId, items: [{ tier: 'VIP', qty: 2 }] });
    expect(res.statusCode).toBe(201);
    return res.json<BookingResponse>();
  }

  it('expires overdue bookings and leaves live holds alone', async () => {
    const pending = await reserveTwoVip('alice');
    const processing = await reserveTwoVip('bob');
    const live = await reserveTwoVip('carol');
    await expireHold(env.pool, pending.id);
    await expireHold(env.pool, processing.id);
    // Bob's payment got stuck mid-flight.
    await env.pool.query(`UPDATE bookings SET status = 'PROCESSING' WHERE id = $1`, [
      processing.id,
    ]);

    expect(await releaseExpiredHolds(env.pool, 1)).toBe(2);

    for (const id of [pending.id, processing.id]) {
      expect(await bookingStatus(env.pool, id)).toBe('EXPIRED');
      expect(await ticketStatuses(env.pool, id)).toEqual({});
    }
    expect(await bookingStatus(env.pool, live.id)).toBe('PENDING');
    expect(await ticketStatuses(env.pool, live.id)).toEqual({ HELD: 2 });
  });

  it('leaves tickets that another booking already took', async () => {
    await limitStock(env.pool, 'VIP', 2);
    const alice = await reserveTwoVip('alice');
    await expireHold(env.pool, alice.id);
    const bob = await reserveTwoVip('bob');

    expect(await releaseExpiredHolds(env.pool)).toBe(1);

    expect(await bookingStatus(env.pool, alice.id)).toBe('EXPIRED');
    expect(await ticketStatuses(env.pool, bob.id)).toEqual({ HELD: 2 });
  });
});
