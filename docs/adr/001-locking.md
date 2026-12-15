# ADR 001: Preventing double-booking with row locks

Status: Accepted

## Context

Many users can try to buy the last tickets of a tier at the same moment. A ticket must never end up in two bookings. The solution also has to stay fast under load (peak ~50k concurrent users, booking p95 < 500ms), so buyers shouldn't queue behind each other more than necessary.

## Options considered

1. **One counter per tier.** `UPDATE ticket_tiers SET available = available - $n WHERE id = $1 AND available >= $n`. Atomic and simple, but every buyer of a tier updates the same row, so they all wait on one row lock. Holds and expiry also need separate bookkeeping to put quantities back, which is easy to get wrong.
2. **One row per ticket, locked with `FOR UPDATE SKIP LOCKED`.** Each request locks specific free rows. Other requests skip those rows and take the next free ones instead of waiting. Every ticket carries its own status, booking and hold expiry.
3. **SERIALIZABLE transactions.** Correct, but conflicting transactions abort and have to retry. With many buyers on the same tier that means lots of retries and latency spikes.
4. **A Redis (distributed) lock.** Extra infrastructure, and the lock can expire while a transaction is still running. The database still has to be the source of truth, so it adds risk without removing any.

## Decision

Option 2. The reserve step runs in one short transaction. For each requested tier, in tier id order:

```sql
SELECT id FROM tickets
WHERE tier_id = $1
  AND (status = 'AVAILABLE' OR (status = 'HELD' AND held_until < now()))
ORDER BY id
LIMIT $2
FOR UPDATE SKIP LOCKED;
```

- Fewer rows than requested: roll back everything (the order is all-or-nothing across tiers) and return 409 `SOLD_OUT`.
- Otherwise: mark the rows `HELD`, set `booking_id` and `held_until = now() + hold TTL`, commit.

Why this can't double-book:

- A row lock belongs to one transaction at a time, and `SKIP LOCKED` never returns a row another transaction has locked.
- If a row was taken and committed just before our query reaches it, Postgres re-checks the `WHERE` against the latest version before locking. That version is `HELD` with a future `held_until`, so it no longer matches.
- Database constraints back this up (e.g. a `HELD` or `SOLD` ticket must have a `booking_id`), so a bug in app code fails loudly instead of corrupting data.

## Consequences

- Buyers don't wait on each other's ticket locks, and the transaction stays in the millisecond range.
- **Sold out can be reported too early.** Rows locked by a transaction that later rolls back are skipped, so a request can get 409 while tickets free up a moment later. We accept this: overselling is far worse than asking someone to try again. For the same reason, the "remaining" count in the 409 response is approximate.
- Expired holds are reclaimed by the same query, so correctness doesn't depend on the background sweeper running on time.
- `held_until` uses the database clock (`now()`), never an API server's clock, so clock drift between servers can't shorten or extend a hold.
- Tiers are locked in a fixed order. With `SKIP LOCKED` there is no waiting on ticket rows, so this is mostly a safeguard: it keeps us deadlock-free if we later lock specific seats without `SKIP LOCKED`.
- One row per ticket means 5,300 rows for the seeded concert. That is small for Postgres, and an index on `(tier_id, status)` keeps the lookup fast. A stadium-size event (~100k tickets) is still fine.
