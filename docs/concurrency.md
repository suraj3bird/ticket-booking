# Concurrency design

The one thing this system must never do is sell the same ticket twice. This page explains how it avoids that, which races it handles, and how we checked it. The decision records ([001](adr/001-locking.md), [002](adr/002-hold-pay-confirm.md), [003](adr/003-idempotency.md)) cover the alternatives we considered.

## The short version

- Every ticket is its own row in Postgres. Selling a ticket means changing that row, and Postgres row locks make sure only one transaction can change it at a time.
- Reserving locks free rows with `FOR UPDATE SKIP LOCKED`. Buyers never wait for each other: each one takes rows nobody else has locked, or finds there are none left.
- The database holds the invariants, not the app: CHECK constraints tie a ticket's status to its booking, and a UNIQUE constraint makes idempotency keys stick.
- No lock is ever held while waiting on the payment provider. Locks last milliseconds.

## Reserve: holding tickets

`POST /api/bookings` runs one short transaction ([booking.service.ts](../apps/api/src/modules/booking/booking.service.ts)):

1. Insert the booking with `ON CONFLICT (user_id, idempotency_key) DO NOTHING`. If the key was used before, return that booking instead (see [Idempotency](#idempotency)).
2. For each tier in the order, **in tier id order**, lock the tickets:

   ```sql
   SELECT id FROM tickets
   WHERE tier_id = $1
     AND (status = 'AVAILABLE' OR (status = 'HELD' AND held_until < now()))
   ORDER BY id
   LIMIT $2
   FOR UPDATE SKIP LOCKED
   ```

3. If fewer rows come back than requested, throw `SOLD_OUT`. The transaction rolls back, so nothing from the order is held (all-or-nothing).
4. Otherwise mark the rows `HELD` with this booking's id and expiry, insert the order lines, and commit.

Why each part is there:

- **`FOR UPDATE`** locks the returned rows until commit. A second transaction can't take them in the meantime.
- **`SKIP LOCKED`** makes a second buyer skip those rows and take the next free ones, instead of queueing. Under a rush, a sold-out answer comes back straight away rather than after a wait.
- **Re-check on commit.** If a row was taken and committed just before we reach it, Postgres re-checks the `WHERE` clause on the newest version of the row before locking it. That version is `HELD` with a future `held_until`, so it no longer matches. This is what makes the default `READ COMMITTED` isolation level enough.
- **Expired holds count as free.** A ticket whose hold ran out can be taken straight away, so correctness never depends on the sweeper having run.
- **Tier id order.** With `SKIP LOCKED` nobody waits, so there are no deadlocks to avoid. The order matters for a different reason: if two multi-tier orders locked tiers in opposite orders, each could grab some of what the other needs, and both could fail even though one of them would fit. Locking in a fixed order means one of them wins.
- **Same expiry, to the microsecond.** `held_until` is copied from the booking in SQL, not passed from JavaScript, so the ticket and the booking can never disagree about when the hold ends.

## Pay and confirm

`POST /api/bookings/:id/pay` has three phases, so no lock is held during the payment call:

1. **Claim.** One conditional update moves the booking from `PENDING` to `PROCESSING`, and only if its hold hasn't expired. Only one request can win it. A second pay request sees `PROCESSING` and gets 409; a pay request for an already confirmed booking gets 200 with no new charge.
2. **Charge.** Call the payment gateway with no transaction open. A slow provider can't block anyone else.
3. **Confirm.** A second short transaction locks the booking row, then its tickets that are still validly held (`held_until > now()`). If every ordered ticket is there, they become `SOLD` and the booking `CONFIRMED`. If not, the hold ran out and someone took some tickets: nothing is sold, the rest are released, the booking becomes `EXPIRED`, and the payment is logged as needing a refund.

A declined card moves the booking back to `PENDING`. The tickets stay held until the original expiry, so the user can try again.

## Expiry and the sweeper

Every 10 seconds a sweeper ([release-expired-holds.ts](../apps/api/src/jobs/release-expired-holds.ts)) finds `PENDING` and `PROCESSING` bookings past their hold, marks them `EXPIRED` and frees their tickets, in one SQL statement and in batches of 500. It uses `SKIP LOCKED` too, so several API instances can each run a sweeper without doing the same work twice.

The sweeper only tidies up. Reserve already treats expired holds as free, and confirm already refuses expired tickets, so a slow or stopped sweeper can't cause a wrong sale.

### Lock order between confirm and the sweeper

Both change a booking and its tickets, so they could deadlock if each held one lock and waited for the other. Both lock the **booking row first, tickets second**. The sweeper also uses `SKIP LOCKED`, so it skips a booking that confirm is working on instead of waiting. Whichever gets the booking first decides it.

## Idempotency

The client sends an `Idempotency-Key` (a UUID, made once per checkout attempt) with each reserve. `UNIQUE (user_id, idempotency_key)` plus `ON CONFLICT DO NOTHING` means five copies of the same request, arriving together, create one booking. The others get that booking back.

A hash of the request (event and items, sorted by tier) is stored with the key. The same key with a different body gets 422. A sold-out attempt stores nothing, so a retry with the same key gets a fresh try. Details: [ADR 003](adr/003-idempotency.md).

## What the database enforces

From [001_init.sql](../apps/api/migrations/001_init.sql):

- `tickets_status_fields`: an `AVAILABLE` ticket has no booking and no expiry; a `HELD` ticket has both; a `SOLD` ticket has a booking.
- A ticket has one `booking_id` column, so it can't belong to two bookings at once.
- `UNIQUE (user_id, idempotency_key)` on bookings.
- Status values, line quantities (1 to 10) and prices (above 0) are checked.

If the application code had a bug, these constraints would turn a double sale into a failed transaction instead.

## Races and how each is handled

| Race | What happens | Test |
| --- | --- | --- |
| 200 users try to buy the last 10 tickets | Exactly 10 succeed, 190 get 409, no ticket is linked to two bookings | `concurrency.test.ts` |
| Two multi-tier orders want overlapping tiers | Locked in tier id order, so one completes rather than both failing | `concurrency.test.ts` |
| Same reserve request sent 5 times at once | One booking; all 5 responses return it | `idempotency.test.ts` |
| Same key, different body | 422 | `idempotency.test.ts` |
| Two pay requests for one booking at once | One charge; the other gets 409 | `pay.test.ts` |
| Pay request repeated after success | 200, no second charge | `pay.test.ts` |
| Pay after the hold expired | 410, no charge | `hold-expiry.test.ts` |
| Hold expires during payment and another user takes the tickets | 410; booking `EXPIRED`; the other user keeps the tickets | `hold-expiry.test.ts` |
| Hold expires during payment and nobody takes the tickets | 410; booking `EXPIRED`; tickets freed | `hold-expiry.test.ts` |
| Another user reserves tickets from an expired hold | Allowed straight away, without waiting for the sweeper | `hold-expiry.test.ts` |
| Sweeper runs while another booking took the expired tickets | The sweeper leaves that booking's tickets alone | `sweeper.test.ts` |
| Sweeper and confirm reach the same booking | Booking row locked first by both; whoever is first decides | lock order, see above |

## How we know it works

**Tests run against a real Postgres** in Docker (Testcontainers), never a mock, because the behaviour under test is Postgres locking. There are 44 API tests; the concurrency, idempotency, payment, expiry and sweeper ones are in the table above.

**We broke the code on purpose** to check the tests catch it:

| Deliberate bug | Result |
| --- | --- |
| Remove the row lock (`FOR UPDATE SKIP LOCKED`) | 43 of 200 buyers "got" one of only 10 tickets; both concurrency tests failed |
| Lock tiers in request order instead of id order | The multi-tier test failed in 1 of 3 runs |
| Skip the request hash check | The 422 test failed |
| Remove `ON CONFLICT` | 3 tests failed; 4 of 5 parallel requests returned 500 |
| Let the payment claim ignore expiry | 1 test failed |
| Let the payment claim skip the `PENDING` check | 2 tests failed (double charge) |
| Let confirm ignore `held_until` | Passed at first, which showed a missing test; with it added, it fails |
| Let the sweeper ignore booking status | 1 test failed |

**Load test** ([scripts/load-test.ts](../scripts/load-test.ts)) against the full Docker stack on a laptop:

| Run | Result | p50 | p95 | p99 |
| --- | --- | --- | --- | --- |
| 1,000 requests for GA, 100 at a time | 1,000 held, 1,406 requests/s | 63 ms | 146 ms | 193 ms |
| 2,000 buyers for 100 VIP, 200 at a time | 100 held, 1,900 sold out, 3,341 requests/s | 54 ms | 95 ms | 122 ms |

Both runs ended with inventory matching the successful requests exactly, and a direct database check found no booking with the wrong number of tickets. The contended run is faster, not slower: with `SKIP LOCKED`, losing buyers get their 409 without waiting on anyone's lock.
