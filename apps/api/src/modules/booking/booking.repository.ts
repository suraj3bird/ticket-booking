import type { BookingStatus, TierCode } from '@ticket-booking/shared';
import type { PoolClient } from 'pg';
import type { Queryable } from '../../db/pool.js';

export interface TierRow {
  id: string;
  code: TierCode;
  priceCents: number;
}

export interface BookingRow {
  id: string;
  eventId: string;
  status: BookingStatus;
  requestHash: string;
  totalCents: number;
  holdExpiresAt: Date;
  createdAt: Date;
}

export interface BookingItemRow {
  tier: TierCode;
  qty: number;
  unitPriceCents: number;
}

export interface NewBooking {
  userId: string;
  eventId: string;
  idempotencyKey: string;
  requestHash: string;
  totalCents: number;
  holdTtlSeconds: number;
}

export interface NewBookingItem {
  tierId: string;
  qty: number;
  unitPriceCents: number;
}

const BOOKING_COLUMNS = `
  id,
  event_id AS "eventId",
  status,
  request_hash AS "requestHash",
  total_cents AS "totalCents",
  hold_expires_at AS "holdExpiresAt",
  created_at AS "createdAt"`;

/** Tiers in id order. Reserve walks this list, which fixes the order rows are locked in. */
export async function findTiersForEvent(db: Queryable, eventId: string): Promise<TierRow[]> {
  const { rows } = await db.query<TierRow>(
    `SELECT id, code, price_cents AS "priceCents"
     FROM ticket_tiers
     WHERE event_id = $1
     ORDER BY id`,
    [eventId],
  );
  return rows;
}

/**
 * Inserts the booking, or returns undefined if this user already used the key.
 *
 * Two requests with the same key: the second insert blocks on the unique index
 * until the first transaction ends. If the first commits, this one hits the
 * conflict and returns nothing; if the first rolls back, this one goes ahead.
 * The hold expiry uses the database clock so app server clocks don't matter.
 */
export async function insertBooking(
  client: PoolClient,
  booking: NewBooking,
): Promise<BookingRow | undefined> {
  const { rows } = await client.query<BookingRow>(
    `INSERT INTO bookings
       (user_id, event_id, idempotency_key, request_hash, status, total_cents, hold_expires_at)
     VALUES ($1, $2, $3, $4, 'PENDING', $5, now() + make_interval(secs => $6))
     ON CONFLICT (user_id, idempotency_key) DO NOTHING
     RETURNING ${BOOKING_COLUMNS}`,
    [
      booking.userId,
      booking.eventId,
      booking.idempotencyKey,
      booking.requestHash,
      booking.totalCents,
      booking.holdTtlSeconds,
    ],
  );
  return rows[0];
}

export async function findBookingByKey(
  db: Queryable,
  userId: string,
  idempotencyKey: string,
): Promise<BookingRow | undefined> {
  const { rows } = await db.query<BookingRow>(
    `SELECT ${BOOKING_COLUMNS} FROM bookings WHERE user_id = $1 AND idempotency_key = $2`,
    [userId, idempotencyKey],
  );
  return rows[0];
}

export async function findBookingById(
  db: Queryable,
  bookingId: string,
): Promise<BookingRow | undefined> {
  const { rows } = await db.query<BookingRow>(
    `SELECT ${BOOKING_COLUMNS} FROM bookings WHERE id = $1`,
    [bookingId],
  );
  return rows[0];
}

/**
 * Locks up to `qty` free tickets of one tier and returns their ids. This is the
 * query that prevents double-booking:
 *
 * - FOR UPDATE locks each returned row until our transaction ends, so no other
 *   transaction can take it in the meantime.
 * - SKIP LOCKED makes concurrent buyers skip rows someone else has locked and
 *   take the next free ones, instead of queueing behind each other.
 * - If a row was taken and committed just before we reach it, Postgres re-checks
 *   the WHERE clause on the latest version before locking. That version is HELD
 *   with a future held_until, so it no longer matches.
 * - Expired holds count as free, so correctness never waits for the sweeper.
 *
 * Fewer rows than `qty` means the tier can't cover the request right now.
 */
export async function lockFreeTickets(
  client: PoolClient,
  tierId: string,
  qty: number,
): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id
     FROM tickets
     WHERE tier_id = $1
       AND (status = 'AVAILABLE' OR (status = 'HELD' AND held_until < now()))
     ORDER BY id
     LIMIT $2
     FOR UPDATE SKIP LOCKED`,
    [tierId, qty],
  );
  return rows.map((row) => row.id);
}

/** Marks locked tickets as held, with exactly the booking's expiry (copied in SQL, not via JS). */
export async function holdTickets(
  client: PoolClient,
  ticketIds: string[],
  bookingId: string,
): Promise<void> {
  await client.query(
    `UPDATE tickets
     SET status = 'HELD',
         booking_id = $2,
         held_until = (SELECT hold_expires_at FROM bookings WHERE id = $2)
     WHERE id = ANY($1::bigint[])`,
    [ticketIds, bookingId],
  );
}

export async function insertBookingItems(
  client: PoolClient,
  bookingId: string,
  items: NewBookingItem[],
): Promise<void> {
  await client.query(
    `INSERT INTO booking_items (booking_id, tier_id, qty, unit_price_cents)
     SELECT $1::uuid, * FROM unnest($2::bigint[], $3::int[], $4::int[])`,
    [
      bookingId,
      items.map((item) => item.tierId),
      items.map((item) => item.qty),
      items.map((item) => item.unitPriceCents),
    ],
  );
}

export async function findBookingItems(
  db: Queryable,
  bookingId: string,
): Promise<BookingItemRow[]> {
  const { rows } = await db.query<BookingItemRow>(
    `SELECT t.code AS tier, i.qty, i.unit_price_cents AS "unitPriceCents"
     FROM booking_items i
     JOIN ticket_tiers t ON t.id = i.tier_id
     WHERE i.booking_id = $1
     ORDER BY t.id`,
    [bookingId],
  );
  return rows;
}

/** A user's bookings, newest first. */
export async function findBookingsForUser(
  db: Queryable,
  userId: string,
  limit: number,
): Promise<BookingRow[]> {
  const { rows } = await db.query<BookingRow>(
    `SELECT ${BOOKING_COLUMNS} FROM bookings
     WHERE user_id = $1
     ORDER BY created_at DESC, id
     LIMIT $2`,
    [userId, limit],
  );
  return rows;
}

/** Items for several bookings in one query, grouped by booking id. */
export async function findItemsForBookings(
  db: Queryable,
  bookingIds: string[],
): Promise<Map<string, BookingItemRow[]>> {
  const { rows } = await db.query<BookingItemRow & { bookingId: string }>(
    `SELECT i.booking_id AS "bookingId", t.code AS tier, i.qty,
            i.unit_price_cents AS "unitPriceCents"
     FROM booking_items i
     JOIN ticket_tiers t ON t.id = i.tier_id
     WHERE i.booking_id = ANY($1::uuid[])
     ORDER BY t.id`,
    [bookingIds],
  );
  const byBooking = new Map<string, BookingItemRow[]>();
  for (const { bookingId, ...item } of rows) {
    byBooking.set(bookingId, [...(byBooking.get(bookingId) ?? []), item]);
  }
  return byBooking;
}

export async function findBookingForUser(
  db: Queryable,
  bookingId: string,
  userId: string,
): Promise<BookingRow | undefined> {
  const { rows } = await db.query<BookingRow>(
    `SELECT ${BOOKING_COLUMNS} FROM bookings WHERE id = $1 AND user_id = $2`,
    [bookingId, userId],
  );
  return rows[0];
}

/**
 * PENDING -> PROCESSING, only while the hold is valid. A single conditional update,
 * so when two pay requests race, exactly one gets the row and calls the gateway.
 */
export async function claimForPayment(
  db: Queryable,
  bookingId: string,
  userId: string,
): Promise<BookingRow | undefined> {
  const { rows } = await db.query<BookingRow>(
    `UPDATE bookings
     SET status = 'PROCESSING', updated_at = now()
     WHERE id = $1 AND user_id = $2 AND status = 'PENDING' AND hold_expires_at > now()
     RETURNING ${BOOKING_COLUMNS}`,
    [bookingId, userId],
  );
  return rows[0];
}

/** Changes status only if it is still `from`. Returns false if something else moved it first. */
export async function updateBookingStatus(
  db: Queryable,
  bookingId: string,
  from: BookingStatus,
  to: BookingStatus,
): Promise<boolean> {
  const result = await db.query(
    `UPDATE bookings SET status = $3, updated_at = now() WHERE id = $1 AND status = $2`,
    [bookingId, from, to],
  );
  return result.rowCount === 1;
}

/**
 * Locks the booking row. Confirm takes this lock before touching tickets, and the
 * sweeper locks bookings first too (with SKIP LOCKED), so the two can never hold
 * one lock each while waiting for the other.
 */
export async function lockBooking(
  client: PoolClient,
  bookingId: string,
): Promise<BookingRow | undefined> {
  const { rows } = await client.query<BookingRow>(
    `SELECT ${BOOKING_COLUMNS} FROM bookings WHERE id = $1 FOR UPDATE`,
    [bookingId],
  );
  return rows[0];
}

/**
 * Locks this booking's tickets that are still validly held. A ticket whose hold ran
 * out may already belong to someone else (reclaimed by reserve), so it isn't counted.
 */
export async function lockValidHeldTickets(
  client: PoolClient,
  bookingId: string,
): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id FROM tickets
     WHERE booking_id = $1 AND status = 'HELD' AND held_until > now()
     FOR UPDATE`,
    [bookingId],
  );
  return rows.map((row) => row.id);
}

export async function countOrderedTickets(db: Queryable, bookingId: string): Promise<number> {
  const { rows } = await db.query<{ total: number }>(
    'SELECT coalesce(sum(qty), 0)::int AS total FROM booking_items WHERE booking_id = $1',
    [bookingId],
  );
  return rows[0]?.total ?? 0;
}

export async function sellTickets(client: PoolClient, ticketIds: string[]): Promise<void> {
  await client.query(
    `UPDATE tickets SET status = 'SOLD', held_until = NULL WHERE id = ANY($1::bigint[])`,
    [ticketIds],
  );
}

export async function releaseHeldTickets(client: PoolClient, bookingId: string): Promise<void> {
  await client.query(
    `UPDATE tickets
     SET status = 'AVAILABLE', booking_id = NULL, held_until = NULL
     WHERE booking_id = $1 AND status = 'HELD'`,
    [bookingId],
  );
}

/**
 * Expires up to `limit` overdue bookings and frees their held tickets in one statement.
 * - Bookings are locked first, like confirm does, so the two never deadlock.
 * - SKIP LOCKED passes over a booking that confirm is working on. Confirm then
 *   decides it, and a later run picks it up if it's still overdue.
 * - A ticket that reserve already took for another booking has a new booking_id,
 *   so it isn't touched here.
 * Returns how many bookings were expired.
 */
export async function expireOverdueBookings(db: Queryable, limit: number): Promise<number> {
  const { rows } = await db.query<{ expired: number }>(
    `WITH overdue AS (
       SELECT id FROM bookings
       WHERE status IN ('PENDING', 'PROCESSING') AND hold_expires_at <= now()
       ORDER BY hold_expires_at
       LIMIT $1
       FOR UPDATE SKIP LOCKED
     ),
     expired AS (
       UPDATE bookings SET status = 'EXPIRED', updated_at = now()
       WHERE id IN (SELECT id FROM overdue)
       RETURNING id
     ),
     released AS (
       UPDATE tickets SET status = 'AVAILABLE', booking_id = NULL, held_until = NULL
       WHERE booking_id IN (SELECT id FROM expired) AND status = 'HELD'
     )
     SELECT count(*)::int AS expired FROM expired`,
    [limit],
  );
  return rows[0]?.expired ?? 0;
}
