# ADR 002: Hold, pay, confirm

Status: Accepted

## Context

Booking involves a payment, and payments are slow and can fail. Tickets must stay reserved while the user pays, and no database lock may be held while we wait on the payment provider. A failed payment shouldn't cost the user their tickets right away, and one booking must never be charged twice.

## Options considered

1. **One transaction around everything**, including the payment call. Simple, but it holds ticket locks for as long as the provider takes. One slow provider response would block other buyers and exhaust database connections.
2. **Charge first, then reserve.** No locks during payment, but the user can be charged and then find the tickets sold out.
3. **Hold, then pay, then confirm.** Reserve the tickets with an expiry, take payment with no locks held, then confirm in a second short transaction.

## Decision

Option 3. A booking moves through these statuses:

```
PENDING     -> PROCESSING   pay request accepted
PROCESSING  -> CONFIRMED    payment succeeded, hold still valid
PROCESSING  -> PENDING      payment failed, user can retry
PROCESSING  -> EXPIRED      payment finished after the hold ran out
PENDING     -> EXPIRED      hold ran out
```

**Reserve** (`POST /api/bookings`): the transaction from ADR 001. The booking starts as `PENDING` and its tickets are `HELD` for 5 minutes (`HOLD_TTL_SECONDS`).

**Pay** (`POST /api/bookings/:id/pay`):

1. Claim the booking with one conditional update:
   `UPDATE bookings SET status = 'PROCESSING' WHERE id = $1 AND user_id = $2 AND status = 'PENDING' AND hold_expires_at > now()`.
   Only one request can win this. If no row changes, we answer based on the current status:
   - `CONFIRMED`: 200 with the booking, no new charge. This makes pay safe to retry.
   - `PROCESSING`: 409 `PAYMENT_IN_PROGRESS`.
   - expired: 410 `HOLD_EXPIRED`.
2. Call the payment gateway. No transaction is open and no lock is held.
3. Payment succeeded: in one short transaction, lock the booking row (it must still be `PROCESSING`), then lock its tickets that are `HELD` with `held_until > now()`.
   - All ordered tickets found: they become `SOLD` and the booking becomes `CONFIRMED`.
   - Fewer than ordered (the hold ran out and someone took some tickets): nothing is sold, the remaining held tickets are released, the booking becomes `EXPIRED`, and we return 410. The charge is logged as needing a refund.
4. Payment failed: booking goes back to `PENDING` and we return 402. The tickets stay held until the original expiry, so the user can retry. The hold is not extended.

**Expiry**: a sweeper runs every 10 seconds (`SWEEPER_INTERVAL_SECONDS`). It finds `PENDING` and `PROCESSING` bookings whose hold has passed, marks them `EXPIRED` and sets their held tickets back to `AVAILABLE`. With several API instances it uses `SKIP LOCKED`, so two sweepers never handle the same booking. The sweeper only tidies up: the reserve query already treats expired holds as free (ADR 001).

### Lock order

Confirm and the sweeper both change a booking and its tickets, so they could deadlock if each held one lock and waited for the other. To prevent that, both lock the booking row first and its tickets second:

- Confirm locks the booking with `FOR UPDATE`, then the tickets.
- The sweeper picks bookings with `FOR UPDATE SKIP LOCKED`, then releases their tickets in the same statement. A booking that confirm is working on is skipped, not waited for. Confirm then decides it, and if it's still overdue a later sweeper run picks it up.
- Reserve never waits on a lock (`SKIP LOCKED`, ADR 001), so it can't be part of a deadlock either.

Once confirm has the booking lock, the sweeper can't expire that booking. The reverse also holds: if the sweeper expired it first, confirm finds it no longer `PROCESSING` and returns 410. The sweeper only releases tickets still linked to the expired booking. A ticket that reserve already gave to another booking is left alone.

## Consequences

- Locks last milliseconds. A slow payment provider can't block other buyers.
- An abandoned checkout keeps tickets out of stock for up to 5 minutes. The limit of 10 per tier per order limits hoarding; per-user limits would be future work.
- A payment that completes after the hold expired is charged but not fulfilled. We only log it here. A real system would refund it automatically.
- If the server crashes after the gateway call, the booking stays `PROCESSING` until the sweeper expires it. A real system would ask the provider whether the payment went through before deciding. This is listed as future work.
- Every step is a single conditional update or a short transaction, so a retry at any point is safe.
