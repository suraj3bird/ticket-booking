import type { BookingResponse, CreateBookingRequest } from '@ticket-booking/shared';
import type { Pool } from 'pg';
import { withTransaction } from '../../db/tx.js';
import { NotFoundError } from '../../errors.js';
import type { ChargeResult, PaymentGateway } from '../payment/payment.gateway.js';
import {
  HoldExpiredError,
  IdempotencyMismatchError,
  PaymentFailedError,
  PaymentInProgressError,
  SoldOutError,
} from './booking.errors.js';
import { buildOrderLines, hashRequest, orderTotalCents } from './booking.order.js';
import {
  type BookingItemRow,
  type BookingRow,
  claimForPayment,
  countOrderedTickets,
  findBookingById,
  findBookingByKey,
  findBookingForUser,
  findBookingItems,
  findBookingsForUser,
  findItemsForBookings,
  findTiersForEvent,
  holdTickets,
  insertBooking,
  insertBookingItems,
  lockBooking,
  lockFreeTickets,
  lockValidHeldTickets,
  releaseHeldTickets,
  sellTickets,
  updateBookingStatus,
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

export interface PayInput {
  bookingId: string;
  userId: string;
  paymentToken: string;
}

export interface BookingService {
  reserve(input: ReserveInput): Promise<ReserveResult>;
  pay(input: PayInput): Promise<BookingResponse>;
  getBooking(bookingId: string, userId: string): Promise<BookingResponse>;
  listBookings(userId: string): Promise<BookingResponse[]>;
}

// Enough for any real user's history; a full history page would paginate.
const MY_BOOKINGS_LIMIT = 50;

function toResponse(booking: BookingRow, items: BookingItemRow[]): BookingResponse {
  return {
    id: booking.id,
    eventId: booking.eventId,
    status: booking.status,
    items,
    totalCents: booking.totalCents,
    holdExpiresAt: booking.holdExpiresAt.toISOString(),
    createdAt: booking.createdAt.toISOString(),
    serverTime: new Date().toISOString(),
  };
}

export interface WarnLogger {
  warn(details: Record<string, unknown>, message: string): void;
}

export interface BookingServiceDeps {
  pool: Pool;
  paymentGateway: PaymentGateway;
  holdTtlSeconds: number;
  log: WarnLogger;
}

export function createBookingService({
  pool,
  paymentGateway,
  holdTtlSeconds,
  log,
}: BookingServiceDeps): BookingService {
  async function loadBooking(bookingId: string): Promise<BookingResponse> {
    const booking = await findBookingById(pool, bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found', { bookingId });
    }
    return toResponse(booking, await findBookingItems(pool, bookingId));
  }

  // Pay couldn't claim the booking: explain why from its current status.
  async function explainUnclaimed(bookingId: string, userId: string): Promise<BookingResponse> {
    const booking = await findBookingForUser(pool, bookingId, userId);
    if (!booking) {
      throw new NotFoundError('Booking not found', { bookingId });
    }
    if (booking.status === 'CONFIRMED') {
      return loadBooking(bookingId); // already paid: answer again, never charge twice
    }
    if (booking.status === 'PROCESSING') {
      throw new PaymentInProgressError();
    }
    throw new HoldExpiredError(); // EXPIRED, or PENDING whose hold has passed
  }

  // Second short transaction. Returns false if the hold ran out before we got here.
  function confirm(bookingId: string): Promise<boolean> {
    return withTransaction(pool, async (client) => {
      const booking = await lockBooking(client, bookingId);
      if (booking?.status !== 'PROCESSING') {
        return false; // the sweeper expired it while the payment was running
      }
      const ticketIds = await lockValidHeldTickets(client, bookingId);
      if (ticketIds.length === (await countOrderedTickets(client, bookingId))) {
        await sellTickets(client, ticketIds);
        await updateBookingStatus(client, bookingId, 'PROCESSING', 'CONFIRMED');
        return true;
      }
      await releaseHeldTickets(client, bookingId);
      await updateBookingStatus(client, bookingId, 'PROCESSING', 'EXPIRED');
      return false;
    });
  }

  return {
    async reserve({ userId, idempotencyKey, request }) {
      const tiers = await findTiersForEvent(pool, request.eventId);
      if (tiers.length === 0) {
        throw new NotFoundError('Event not found', { eventId: request.eventId });
      }
      const lines = buildOrderLines(tiers, request);
      const requestHash = hashRequest(request);
      const totalCents = orderTotalCents(lines);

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

    async pay({ bookingId, userId, paymentToken }) {
      const claimed = await claimForPayment(pool, bookingId, userId);
      if (!claimed) {
        return explainUnclaimed(bookingId, userId);
      }

      // No transaction is open here: a slow provider must never hold ticket locks.
      let result: ChargeResult;
      try {
        result = await paymentGateway.charge({
          bookingId,
          amountCents: claimed.totalCents,
          paymentToken,
        });
      } catch (err) {
        await updateBookingStatus(pool, bookingId, 'PROCESSING', 'PENDING');
        throw err;
      }

      if (!result.approved) {
        // Keep the hold so the user can retry. If the sweeper expired it meanwhile, say so.
        if (!(await updateBookingStatus(pool, bookingId, 'PROCESSING', 'PENDING'))) {
          throw new HoldExpiredError();
        }
        throw new PaymentFailedError(claimed.holdExpiresAt);
      }

      if (!(await confirm(bookingId))) {
        log.warn(
          { bookingId, paymentReference: result.reference, amountCents: claimed.totalCents },
          'payment taken after the hold expired; needs a refund',
        );
        throw new HoldExpiredError();
      }
      return loadBooking(bookingId);
    },

    async getBooking(bookingId, userId) {
      // Another user's booking is a 404, so ids can't be probed for existence.
      if (!(await findBookingForUser(pool, bookingId, userId))) {
        throw new NotFoundError('Booking not found', { bookingId });
      }
      return loadBooking(bookingId);
    },

    async listBookings(userId) {
      const bookings = await findBookingsForUser(pool, userId, MY_BOOKINGS_LIMIT);
      const items = await findItemsForBookings(
        pool,
        bookings.map((booking) => booking.id),
      );
      return bookings.map((booking) => toResponse(booking, items.get(booking.id) ?? []));
    },
  };
}
