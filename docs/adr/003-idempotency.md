# ADR 003: Idempotent booking requests

Status: Accepted

## Context

Requests get retried: the user double-clicks, the network drops the response, or the client times out and tries again. A retried reserve request must not create a second booking or hold more tickets. The server can't tell a retry from a new purchase by looking at the body alone.

## Options considered

1. **Disable the button in the UI.** Needed anyway, but it doesn't help when the response is lost and the client retries.
2. **Dedupe by content**, e.g. same user and same items within a few seconds. A user who really wants a second identical order would be blocked, and a retry after the window would double-book.
3. **Idempotency keys in a separate store** such as Redis. Extra infrastructure, and the key can't be saved atomically with the ticket hold.
4. **A client-generated idempotency key, stored on the booking row with a unique constraint.** The key is saved in the same transaction as the hold.

## Decision

Option 4, together with option 1 in the UI.

**Key.** The client generates `crypto.randomUUID()` when a checkout attempt starts and sends it as the `Idempotency-Key` header. Retries of that attempt reuse the same key. A missing or non-UUID key returns 400. Keys are scoped per user: `UNIQUE(user_id, idempotency_key)`.

**Request hash.** We store a SHA-256 hash of the request body in a fixed form: the event id plus the items sorted by tier. Listing the same items in a different sequence gives the same hash. Listing a tier twice (e.g. GA 2 and GA 3) is rejected with 400, so each order has exactly one form.

**Reserve, first statement of the transaction:**

```sql
INSERT INTO bookings (user_id, idempotency_key, request_hash, status, ...)
VALUES ($1, $2, $3, 'PENDING', ...)
ON CONFLICT (user_id, idempotency_key) DO NOTHING
RETURNING id;
```

- A row comes back: this is a new request, so continue with the ticket locking from ADR 001.
- No row comes back: the key was used before. Load that booking:
  - same hash: return the booking as it is now (200), whatever its status;
  - different hash: 422 `IDEMPOTENCY_MISMATCH`.

**Same key at the same moment.** If two requests with the same key arrive together, the second insert waits on the unique index until the first transaction finishes:

- First commits: the second sees the conflict and returns the same booking.
- First rolls back (e.g. sold out): the second insert goes through and makes its own attempt.

Either way there is only one booking.

**Sold out stores nothing.** The 409 rolls back the whole transaction, key included. A retry with the same key gets a fresh attempt, which is what the user wants after "only 3 left, try fewer".

**Pay endpoint.** No key is needed. The booking id already identifies the operation, and the `PROCESSING` guard from ADR 002 makes concurrent or repeated pay calls safe. A pay retry after a failed payment is a new attempt on purpose.

## Consequences

- Reserve and pay are both safe to retry.
- The key and the ticket hold are saved in one transaction, so one can't exist without the other.
- A replay returns the booking's current state, not a copy of the first response. That is simpler and more useful: a retried request after payment shows `CONFIRMED`.
- If a booking expired, a replay returns it as `EXPIRED`. The UI then starts a new attempt with a new key.
- Keys stay on the booking rows indefinitely. At this scale that is fine; old ones could be cleaned up later.
