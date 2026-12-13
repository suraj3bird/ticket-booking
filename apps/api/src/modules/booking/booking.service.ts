import { createHash } from 'node:crypto';
import type { BookingResponse, CreateBookingRequest, TierCode } from '@ticket-booking/shared';
import type { Pool } from 'pg';
import { withTransaction } from '../../db/tx.js';
import { NotFoundError, ValidationError } from '../../errors.js';
import { IdempotencyMismatchError, SoldOutError } from './booking.errors.js';
import {
  findBookingById,
  findBookingByKey,
  findBookingItems,
  findTiersForEvent,
  holdTickets,
  insertBooking,
  insertBookingItems,
  lockFreeTickets,
  type TierRow,
} from './booking.repository.js';

export interface ReserveInput {
  userId: string;
  idempotencyKey: string;
  request: CreateBookingRequest;
}

export interface ReserveResult {
  booking: BookingResponse;
  /** False when an earlier request with the same key is returned instead. */
  created: boolean;
}

export interface BookingService {
  reserve(input: ReserveInput): Promise<ReserveResult>;
}

interface OrderLine {
  tierId: string;
  tier: TierCode;
  qty: number;
  unitPriceCents: number;
}

// Same order in a different sequence must hash the same, so items are sorted first.
function hashRequest(request: CreateBookingRequest): string {
  const items = [...request.items].sort((a, b) => a.tier.localeCompare(b.tier));
  return createHash('sha256')
    .update(JSON.stringify({ eventId: request.eventId, items }))
    .digest('hex');
}

// Walks tiers in id order, so every transaction locks tiers in the same order.
function toOrderLines(tiers: TierRow[], request: CreateBookingRequest): OrderLine[] {
  const qtyByTier = new Map(request.items.map((item) => [item.tier, item.qty]));
  const lines = tiers.flatMap((tier) => {
    const qty = qtyByTier.get(tier.code);
    return qty === undefined
      ? []
      : [{ tierId: tier.id, tier: tier.code, qty, unitPriceCents: tier.priceCents }];
  });
  if (lines.length !== request.items.length) {
    throw new ValidationError('A requested tier is not sold for this event');
  }
  return lines;
}

export function createBookingService(pool: Pool, holdTtlSeconds: number): BookingService {
  async function loadBooking(bookingId: string): Promise<BookingResponse> {
    const booking = await findBookingById(pool, bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found', { bookingId });
    }
    return {
      id: booking.id,
      eventId: booking.eventId,
      status: booking.status,
      items: await findBookingItems(pool, bookingId),
      totalCents: booking.totalCents,
      holdExpiresAt: booking.holdExpiresAt.toISOString(),
      serverTime: new Date().toISOString(),
    };
  }

  return {
    async reserve({ userId, idempotencyKey, request }) {
      const tiers = await findTiersForEvent(pool, request.eventId);
      if (tiers.length === 0) {
        throw new NotFoundError('Event not found', { eventId: request.eventId });
      }
      const lines = toOrderLines(tiers, request);
      const requestHash = hashRequest(request);
      const totalCents = lines.reduce((sum, line) => sum + line.qty * line.unitPriceCents, 0);

      // One short transaction. Any throw rolls back the booking and every hold,
      // so an order is all-or-nothing across tiers.
      const result = await withTransaction(pool, async (client) => {
        const booking = await insertBooking(client, {
          userId,
          eventId: request.eventId,
          idempotencyKey,
          requestHash,
          totalCents,
          holdTtlSeconds,
        });

        if (!booking) {
          const existing = await findBookingByKey(client, userId, idempotencyKey);
          if (!existing) {
            throw new Error('Idempotency conflict but no booking found for the key');
          }
          if (existing.requestHash !== requestHash) {
            throw new IdempotencyMismatchError();
          }
          return { bookingId: existing.id, created: false };
        }

        for (const line of lines) {
          const ticketIds = await lockFreeTickets(client, line.tierId, line.qty);
          if (ticketIds.length < line.qty) {
            throw new SoldOutError(line.tier, line.qty, ticketIds.length);
          }
          await holdTickets(client, ticketIds, booking.id);
        }
        await insertBookingItems(client, booking.id, lines);
        return { bookingId: booking.id, created: true };
      });

      return { booking: await loadBooking(result.bookingId), created: result.created };
    },
  };
}
