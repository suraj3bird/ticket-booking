import { randomUUID } from 'node:crypto';
import { DEFAULT_EVENT_ID, type BookingResponse } from '@ticket-booking/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { countStatuses, limitStock, reserve } from './helpers/bookings.js';
import { closeTestEnv, createTestEnv, resetDatabase, type TestEnv } from './helpers/test-env.js';

describe('Idempotency-Key on POST /api/bookings', () => {
  let env: TestEnv;

  beforeAll(() => {
    env = createTestEnv();
  });
  beforeEach(() => resetDatabase(env.pool));
  afterAll(() => closeTestEnv(env));

  async function countRows(sql: string): Promise<number> {
    const { rows } = await env.pool.query<{ count: number }>(sql);
    return rows[0]?.count ?? 0;
  }

  it('creates one booking when the same request is sent 5 times at once', async () => {
    const request = {
      userId: 'alice',
      idempotencyKey: randomUUID(),
      items: [{ tier: 'GA' as const, qty: 2 }],
    };

    const responses = await Promise.all(Array.from({ length: 5 }, () => reserve(env.app, request)));

    expect(countStatuses(responses)).toEqual({ 201: 1, 200: 4 });
    const ids = new Set(responses.map((res) => res.json<BookingResponse>().id));
    expect(ids.size).toBe(1);
    expect(await countRows('SELECT count(*)::int AS count FROM bookings')).toBe(1);
    expect(
      await countRows("SELECT count(*)::int AS count FROM tickets WHERE status = 'HELD'"),
    ).toBe(2);
  });

  it('returns 422 when the key is reused with a different body', async () => {
    const idempotencyKey = randomUUID();
    const first = await reserve(env.app, {
      userId: 'alice',
      idempotencyKey,
      items: [{ tier: 'GA', qty: 1 }],
    });

    const second = await reserve(env.app, {
      userId: 'alice',
      idempotencyKey,
      items: [{ tier: 'VIP', qty: 1 }],
    });

    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(422);
    expect(second.json()).toMatchObject({ error: { code: 'IDEMPOTENCY_MISMATCH' } });
    expect(
      await countRows("SELECT count(*)::int AS count FROM tickets WHERE status = 'HELD'"),
    ).toBe(1);
  });

  it.each([
    ['missing', {}],
    ['not a UUID', { 'idempotency-key': 'abc' }],
  ])('returns 400 when the key is %s', async (_, keyHeader) => {
    const res = await env.app.inject({
      method: 'POST',
      url: '/api/bookings',
      headers: { 'x-user-id': 'alice', ...keyHeader },
      payload: { eventId: DEFAULT_EVENT_ID, items: [{ tier: 'GA', qty: 1 }] },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({
      error: { code: 'VALIDATION_ERROR', details: { in: 'headers' } },
    });
  });

  it('keeps keys separate per user', async () => {
    const idempotencyKey = randomUUID();
    const items = [{ tier: 'GA' as const, qty: 1 }];

    const alice = await reserve(env.app, { userId: 'alice', idempotencyKey, items });
    const bob = await reserve(env.app, { userId: 'bob', idempotencyKey, items });

    expect([alice.statusCode, bob.statusCode]).toEqual([201, 201]);
    expect(alice.json<BookingResponse>().id).not.toBe(bob.json<BookingResponse>().id);
  });

  it('stores nothing on sold out, so a retry with the same key gets a fresh attempt', async () => {
    await limitStock(env.pool, 'GA', 1);
    const idempotencyKey = randomUUID();

    const tooMany = await reserve(env.app, {
      userId: 'alice',
      idempotencyKey,
      items: [{ tier: 'GA', qty: 2 }],
    });
    const retry = await reserve(env.app, {
      userId: 'alice',
      idempotencyKey,
      items: [{ tier: 'GA', qty: 1 }],
    });

    expect(tooMany.statusCode).toBe(409);
    expect(retry.statusCode).toBe(201);
  });

  it('treats the same items in a different order as the same request', async () => {
    const idempotencyKey = randomUUID();
    const first = await reserve(env.app, {
      userId: 'alice',
      idempotencyKey,
      items: [
        { tier: 'VIP', qty: 1 },
        { tier: 'GA', qty: 2 },
      ],
    });

    const reordered = await reserve(env.app, {
      userId: 'alice',
      idempotencyKey,
      items: [
        { tier: 'GA', qty: 2 },
        { tier: 'VIP', qty: 1 },
      ],
    });

    expect(reordered.statusCode).toBe(200);
    expect(reordered.json<BookingResponse>().id).toBe(first.json<BookingResponse>().id);
  });
});
