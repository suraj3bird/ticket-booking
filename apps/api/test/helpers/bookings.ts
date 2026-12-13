import { randomUUID } from 'node:crypto';
import { DEFAULT_EVENT_ID, type CreateBookingRequest, type TierCode } from '@ticket-booking/shared';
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
