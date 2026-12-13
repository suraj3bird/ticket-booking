import { DEFAULT_EVENT_ID, type EventTiersResponse } from '@ticket-booking/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeTestEnv, createTestEnv, resetDatabase, type TestEnv } from './helpers/test-env.js';

const tiersUrl = (eventId: string): string => `/api/events/${eventId}/tiers`;

describe('GET /api/events/:id/tiers', () => {
  let env: TestEnv;

  beforeAll(() => {
    env = createTestEnv();
  });
  beforeEach(() => resetDatabase(env.pool));
  afterAll(() => closeTestEnv(env));

  it('returns the event with price and availability per tier', async () => {
    const res = await env.app.inject({ method: 'GET', url: tiersUrl(DEFAULT_EVENT_ID) });

    expect(res.statusCode).toBe(200);
    const body = res.json<EventTiersResponse>();
    expect(body.event).toMatchObject({ id: DEFAULT_EVENT_ID, name: 'Summer Concert' });
    expect(body.tiers).toEqual([
      { code: 'VIP', priceCents: 10000, available: 100 },
      { code: 'FRONT_ROW', priceCents: 5000, available: 200 },
      { code: 'GA', priceCents: 1000, available: 5000 },
    ]);
  });

  it('counts expired holds as available but not active ones', async () => {
    const { rows } = await env.pool.query<{ id: string }>(
      `INSERT INTO bookings (user_id, event_id, idempotency_key, request_hash, status,
                             total_cents, hold_expires_at)
       VALUES ('u1', $1, gen_random_uuid(), 'hash', 'PENDING', 20000, now())
       RETURNING id`,
      [DEFAULT_EVENT_ID],
    );
    const bookingId = rows[0]?.id;
    await env.pool.query(
      `UPDATE tickets SET status = 'HELD', booking_id = $1,
         held_until = CASE WHEN id = 1 THEN now() - interval '1 minute'
                           ELSE now() + interval '5 minutes' END
       WHERE id IN (1, 2)`,
      [bookingId],
    );

    const res = await env.app.inject({ method: 'GET', url: tiersUrl(DEFAULT_EVENT_ID) });

    const vip = res.json<EventTiersResponse>().tiers.find((tier) => tier.code === 'VIP');
    expect(vip?.available).toBe(99);
  });

  it('returns 404 for an unknown event', async () => {
    const res = await env.app.inject({
      method: 'GET',
      url: tiersUrl('00000000-0000-4000-8000-000000000000'),
    });

    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });

  it('returns 400 when the event id is not a UUID', async () => {
    const res = await env.app.inject({ method: 'GET', url: tiersUrl('abc') });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
  });
});
