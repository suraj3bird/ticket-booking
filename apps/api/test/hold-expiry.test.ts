import type { BookingResponse, ErrorResponse } from '@ticket-booking/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  bookingStatus,
  expireHold,
  limitStock,
  pay,
  reserve,
  ticketStatuses,
} from './helpers/bookings.js';
import { closeTestEnv, createTestEnv, resetDatabase, type TestEnv } from './helpers/test-env.js';

describe('hold expiry', () => {
  let env: TestEnv;

  beforeAll(() => {
    env = createTestEnv();
  });
  beforeEach(async () => {
    env.gateway.reset();
    await resetDatabase(env.pool);
    await limitStock(env.pool, 'VIP', 2);
  });
  afterAll(() => closeTestEnv(env));

  async function reserveTwoVip(userId: string): Promise<BookingResponse> {
    const res = await reserve(env.app, { userId, items: [{ tier: 'VIP', qty: 2 }] });
    expect(res.statusCode).toBe(201);
    return res.json<BookingResponse>();
  }

  it('lets another user take tickets from an expired hold', async () => {
    const alice = await reserveTwoVip('alice');

    const tooEarly = await reserve(env.app, { userId: 'bob', items: [{ tier: 'VIP', qty: 2 }] });
    expect(tooEarly.statusCode).toBe(409);

    await expireHold(env.pool, alice.id);
    const bob = await reserveTwoVip('bob');
    expect(await ticketStatuses(env.pool, bob.id)).toEqual({ HELD: 2 });
    expect(await ticketStatuses(env.pool, alice.id)).toEqual({});
  });

  it('refuses to pay for an expired hold without charging', async () => {
    const alice = await reserveTwoVip('alice');
    await expireHold(env.pool, alice.id);

    const res = await pay(env.app, alice.id, 'alice');
    expect(res.statusCode).toBe(410);
    expect(res.json<ErrorResponse>().error.code).toBe('HOLD_EXPIRED');
    expect(env.gateway.charges).toHaveLength(0);
  });

  it('expires the booking when the hold runs out during payment', async () => {
    const alice = await reserveTwoVip('alice');
    let bob: BookingResponse | undefined;
    // While Alice's card is being charged, her hold runs out and Bob takes the tickets.
    env.gateway.beforeReply = async () => {
      await expireHold(env.pool, alice.id);
      bob = await reserveTwoVip('bob');
    };

    const res = await pay(env.app, alice.id, 'alice');
    expect(res.statusCode).toBe(410);
    expect(env.gateway.charges).toHaveLength(1);
    expect(await bookingStatus(env.pool, alice.id)).toBe('EXPIRED');
    expect(await ticketStatuses(env.pool, alice.id)).toEqual({});
    expect(await ticketStatuses(env.pool, bob?.id ?? '')).toEqual({ HELD: 2 });
  });

  it('expires the booking when the hold runs out during payment, even if nobody took the tickets', async () => {
    const alice = await reserveTwoVip('alice');
    env.gateway.beforeReply = () => expireHold(env.pool, alice.id);

    const res = await pay(env.app, alice.id, 'alice');
    expect(res.statusCode).toBe(410);
    expect(await bookingStatus(env.pool, alice.id)).toBe('EXPIRED');
    expect(await ticketStatuses(env.pool, alice.id)).toEqual({});
  });
});
