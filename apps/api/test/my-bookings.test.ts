import type { BookingListResponse, BookingResponse } from '@ticket-booking/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pay, reserve } from './helpers/bookings.js';
import { closeTestEnv, createTestEnv, resetDatabase, type TestEnv } from './helpers/test-env.js';

describe('GET /api/bookings', () => {
  let env: TestEnv;

  beforeAll(() => {
    env = createTestEnv();
  });
  beforeEach(async () => {
    env.gateway.reset();
    await resetDatabase(env.pool);
  });
  afterAll(() => closeTestEnv(env));

  function listBookings(userId: string): Promise<BookingListResponse> {
    return env.app
      .inject({ method: 'GET', url: '/api/bookings', headers: { 'x-user-id': userId } })
      .then((res) => {
        expect(res.statusCode).toBe(200);
        return res.json<BookingListResponse>();
      });
  }

  async function book(userId: string, tier: 'VIP' | 'GA', qty: number): Promise<BookingResponse> {
    const res = await reserve(env.app, { userId, items: [{ tier, qty }] });
    expect(res.statusCode).toBe(201);
    return res.json<BookingResponse>();
  }

  it("returns only the user's own bookings, newest first, with items and status", async () => {
    const first = await book('alice', 'VIP', 2);
    await book('bob', 'GA', 1);
    const second = await book('alice', 'GA', 3);
    await pay(env.app, first.id, 'alice');

    const { bookings } = await listBookings('alice');

    expect(bookings.map((b) => b.id)).toEqual([second.id, first.id]);
    expect(bookings[0]).toMatchObject({
      status: 'PENDING',
      items: [{ tier: 'GA', qty: 3, unitPriceCents: 1000 }],
      totalCents: 3000,
    });
    expect(bookings[1]).toMatchObject({ status: 'CONFIRMED', totalCents: 20000 });
    expect(Date.parse(bookings[0]?.createdAt ?? '')).toBeGreaterThanOrEqual(
      Date.parse(bookings[1]?.createdAt ?? ''),
    );
  });

  it('returns an empty list for a user with no bookings', async () => {
    expect(await listBookings('carol')).toEqual({ bookings: [] });
  });

  it('requires a user', async () => {
    const res = await env.app.inject({ method: 'GET', url: '/api/bookings' });
    expect(res.statusCode).toBe(401);
  });
});
