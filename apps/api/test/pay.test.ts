import type { BookingResponse, ErrorResponse } from '@ticket-booking/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { bookingStatus, pay, reserve, ticketStatuses } from './helpers/bookings.js';
import { closeTestEnv, createTestEnv, resetDatabase, type TestEnv } from './helpers/test-env.js';

describe('POST /api/bookings/:id/pay', () => {
  let env: TestEnv;

  beforeAll(() => {
    env = createTestEnv();
  });
  beforeEach(async () => {
    env.gateway.reset();
    await resetDatabase(env.pool);
  });
  afterAll(() => closeTestEnv(env));

  async function reserveTwoVip(userId: string): Promise<BookingResponse> {
    const res = await reserve(env.app, { userId, items: [{ tier: 'VIP', qty: 2 }] });
    expect(res.statusCode).toBe(201);
    return res.json<BookingResponse>();
  }

  it('confirms the booking, and paying again does not charge twice', async () => {
    const booking = await reserveTwoVip('alice');

    const first = await pay(env.app, booking.id, 'alice');
    expect(first.statusCode).toBe(200);
    expect(first.json<BookingResponse>().status).toBe('CONFIRMED');
    expect(await ticketStatuses(env.pool, booking.id)).toEqual({ SOLD: 2 });

    const second = await pay(env.app, booking.id, 'alice');
    expect(second.statusCode).toBe(200);
    expect(second.json<BookingResponse>().status).toBe('CONFIRMED');

    expect(env.gateway.charges).toEqual([
      { bookingId: booking.id, amountCents: 20000, paymentToken: 'success' },
    ]);
  });

  it('keeps the hold when the card is declined, so the user can retry', async () => {
    const booking = await reserveTwoVip('alice');

    const declined = await pay(env.app, booking.id, 'alice', 'fail');
    expect(declined.statusCode).toBe(402);
    expect(declined.json<ErrorResponse>().error).toMatchObject({
      code: 'PAYMENT_FAILED',
      details: { holdExpiresAt: booking.holdExpiresAt },
    });
    expect(await bookingStatus(env.pool, booking.id)).toBe('PENDING');
    expect(await ticketStatuses(env.pool, booking.id)).toEqual({ HELD: 2 });

    const retry = await pay(env.app, booking.id, 'alice');
    expect(retry.statusCode).toBe(200);
    expect(retry.json<BookingResponse>().status).toBe('CONFIRMED');
    expect(env.gateway.charges).toHaveLength(2);
  });

  it('rejects a second payment while the first is still running', async () => {
    const booking = await reserveTwoVip('alice');
    let finishCharge = (): void => {};
    env.gateway.beforeReply = () => new Promise((resolve) => (finishCharge = resolve));

    const first = pay(env.app, booking.id, 'alice');
    await vi.waitFor(() => expect(env.gateway.charges).toHaveLength(1));

    const second = await pay(env.app, booking.id, 'alice');
    expect(second.statusCode).toBe(409);
    expect(second.json<ErrorResponse>().error.code).toBe('PAYMENT_IN_PROGRESS');

    finishCharge();
    expect((await first).statusCode).toBe(200);
    expect(env.gateway.charges).toHaveLength(1);
  });

  it("hides another user's booking", async () => {
    const booking = await reserveTwoVip('alice');

    const get = await env.app.inject({
      method: 'GET',
      url: `/api/bookings/${booking.id}`,
      headers: { 'x-user-id': 'bob' },
    });
    expect(get.statusCode).toBe(404);

    const payAsBob = await pay(env.app, booking.id, 'bob');
    expect(payAsBob.statusCode).toBe(404);
    expect(env.gateway.charges).toHaveLength(0);
  });
});
