import { randomUUID } from 'node:crypto';
import {
  DEFAULT_EVENT_ID,
  type CreateBookingRequest,
  type PayBookingRequest,
  type TierCode,
} from '@ticket-booking/shared';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import type { Pool } from 'pg';

export interface ReserveOptions {
  items: CreateBookingRequest['items'];
  userId?: string;
  idempotencyKey?: string;
}

/** POST /api/bookings as a fresh user with a fresh key unless given. */
export function reserve(
  app: FastifyInstance,
  { items, userId = `user-${randomUUID()}`, idempotencyKey = randomUUID() }: ReserveOptions,
): Promise<LightMyRequestResponse> {
  return app.inject({
    method: 'POST',
    url: '/api/bookings',
    headers: { 'x-user-id': userId, 'idempotency-key': idempotencyKey },
    payload: { eventId: DEFAULT_EVENT_ID, items },
  });
}

/** Deletes tickets of a tier until only `qty` are left. */
export async function limitStock(pool: Pool, tier: TierCode, qty: number): Promise<void> {
  await pool.query(
    `DELETE FROM tickets WHERE id IN (
       SELECT k.id FROM tickets k
       JOIN ticket_tiers t ON t.id = k.tier_id
       WHERE t.code = $1
       ORDER BY k.id
       OFFSET $2)`,
    [tier, qty],
  );
}

export function countStatuses(responses: LightMyRequestResponse[]): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const res of responses) {
    counts[res.statusCode] = (counts[res.statusCode] ?? 0) + 1;
  }
  return counts;
}

export function pay(
  app: FastifyInstance,
  bookingId: string,
  userId: string,
  simulate: PayBookingRequest['simulate'] = 'success',
): Promise<LightMyRequestResponse> {
  return app.inject({
    method: 'POST',
    url: `/api/bookings/${bookingId}/pay`,
    headers: { 'x-user-id': userId },
    payload: { simulate },
  });
}

/** Moves a booking's hold into the past, as if its TTL had run out. */
export async function expireHold(pool: Pool, bookingId: string): Promise<void> {
  await pool.query(
    `UPDATE bookings SET hold_expires_at = now() - interval '1 second' WHERE id = $1`,
    [bookingId],
  );
  await pool.query(
    `UPDATE tickets SET held_until = now() - interval '1 second' WHERE booking_id = $1`,
    [bookingId],
  );
}

export async function bookingStatus(pool: Pool, bookingId: string): Promise<string | undefined> {
  const { rows } = await pool.query<{ status: string }>(
    'SELECT status FROM bookings WHERE id = $1',
    [bookingId],
  );
  return rows[0]?.status;
}

/** Ticket statuses for a booking, e.g. { HELD: 2 }. */
export async function ticketStatuses(
  pool: Pool,
  bookingId: string,
): Promise<Record<string, number>> {
  const { rows } = await pool.query<{ status: string; n: number }>(
    'SELECT status, count(*)::int AS n FROM tickets WHERE booking_id = $1 GROUP BY status',
    [bookingId],
  );
  return Object.fromEntries(rows.map((row) => [row.status, row.n]));
}
