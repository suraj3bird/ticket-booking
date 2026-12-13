import type { BookingResponse, EventTiersResponse } from '@ticket-booking/shared';
import { DEFAULT_EVENT_ID } from '@ticket-booking/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { limitStock, reserve } from './helpers/bookings.js';
import { closeTestEnv, createTestEnv, resetDatabase, type TestEnv } from './helpers/test-env.js';

describe('POST /api/bookings', () => {
  let env: TestEnv;

  beforeAll(() => {
    env = createTestEnv();
  });
  beforeEach(() => resetDatabase(env.pool));
  afterAll(() => closeTestEnv(env));

  it('holds the tickets and returns the booking', async () => {
    const res = await reserve(env.app, {
      items: [
        { tier: 'VIP', qty: 2 },
        { tier: 'GA', qty: 3 },
      ],
    });

    expect(res.statusCode).toBe(201);
    const booking = res.json<BookingResponse>();
    expect(booking).toMatchObject({
      status: 'PENDING',
      totalCents: 2 * 10000 + 3 * 1000,
      items: [
        { tier: 'VIP', qty: 2, unitPriceCents: 10000 },
        { tier: 'GA', qty: 3, unitPriceCents: 1000 },
      ],
    });
    const holdMs = Date.parse(booking.holdExpiresAt) - Date.parse(booking.serverTime);
    expect(holdMs).toBeGreaterThan(295_000);
    expect(holdMs).toBeLessThanOrEqual(300_000);

    const { rows } = await env.pool.query<{ held: number; sameExpiry: boolean }>(
      `SELECT count(*)::int AS held, bool_and(k.held_until = b.hold_expires_at) AS "sameExpiry"
       FROM tickets k JOIN bookings b ON b.id = k.booking_id
       WHERE b.id = $1 AND k.status = 'HELD'`,
      [booking.id],
    );
    expect(rows[0]).toEqual({ held: 5, sameExpiry: true });
  });

  it('holds nothing when one tier is short (all-or-nothing)', async () => {
    await limitStock(env.pool, 'GA', 1);

    const res = await reserve(env.app, {
      items: [
        { tier: 'VIP', qty: 2 },
        { tier: 'GA', qty: 2 },
      ],
    });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({
      error: { code: 'SOLD_OUT', details: { tier: 'GA', requested: 2, available: 1 } },
    });
    const catalog = await env.app.inject({ url: `/api/events/${DEFAULT_EVENT_ID}/tiers` });
    const vip = catalog.json<EventTiersResponse>().tiers.find((tier) => tier.code === 'VIP');
    expect(vip?.available).toBe(100);
    const { rows } = await env.pool.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM bookings',
    );
    expect(rows[0]?.count).toBe(0);
  });

  it('returns 404 for an unknown event', async () => {
    const res = await env.app.inject({
      method: 'POST',
      url: '/api/bookings',
      headers: { 'x-user-id': 'alice', 'idempotency-key': crypto.randomUUID() },
      payload: { eventId: '00000000-0000-4000-8000-000000000000', items: [{ tier: 'GA', qty: 1 }] },
    });

    expect(res.statusCode).toBe(404);
  });

  it('returns 401 without x-user-id', async () => {
    const res = await env.app.inject({
      method: 'POST',
      url: '/api/bookings',
      headers: { 'idempotency-key': crypto.randomUUID() },
      payload: { eventId: DEFAULT_EVENT_ID, items: [{ tier: 'GA', qty: 1 }] },
    });

    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } });
  });
});
