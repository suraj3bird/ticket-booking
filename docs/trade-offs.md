# Trade-offs and future work

## Trade-offs

Each choice below has a cost. This is what we picked, what we gave up, and why it was worth it here.

### Data and locking

**One row per ticket, not a counter per tier.**
A counter (`UPDATE tiers SET available = available - 2 WHERE available >= 2`) is smaller and very fast, but every buyer of a tier updates the same row, so they queue on one lock. It also leaves no record of which ticket belongs to which booking. One row per ticket spreads the locking across rows, gives each ticket a clear owner and status, and lets the database enforce that a ticket has at most one booking. The cost is more rows (5,300 here, fine into the millions) and a slightly bigger reserve query. [ADR 001](adr/001-locking.md)

**`SKIP LOCKED`, not plain `FOR UPDATE` or optimistic retries.**
Plain `FOR UPDATE` makes buyers queue behind each other, so latency grows with the crowd. Optimistic locking (version columns and retry on conflict) wastes work exactly when contention is highest. `SKIP LOCKED` lets each buyer take rows nobody else holds, and a sold-out answer comes back at once. The cost: tickets aren't handed out in strict arrival order, and a ticket locked by a transaction that later rolls back is briefly invisible to others. Neither matters for a sale.

**`READ COMMITTED`, not `SERIALIZABLE`.**
Row locks and conditional updates give us the guarantees we need, and `READ COMMITTED` never forces a retry. `SERIALIZABLE` would add retry loops on every write path for no extra safety here.

**Raw SQL with `pg`, not an ORM.**
The locking, `ON CONFLICT`, the data-modifying CTE in the sweeper and the transaction boundaries are the heart of this project, and reviewers should see them as written. The cost is hand-written row mapping and no generated migrations. All SQL stays in repository files, so the rest of the code never sees it.

### Booking flow

**Hold, then pay with no lock, then confirm.**
Holding a lock across the payment call would let a slow provider block every other buyer. The cost is a two-step flow with an expiry, and an edge case: a payment that finishes after its hold expired. [ADR 002](adr/002-hold-pay-confirm.md)

**A declined card keeps the hold.**
Releasing tickets on a decline would punish a typo in a card number by putting the tickets back on sale. Keeping the hold lets the user retry until the original expiry, which isn't extended. The cost is that a declining user keeps tickets out of stock for up to 5 minutes, the same as an abandoned checkout.

**A `PROCESSING` status instead of a payments table.**
A conditional update from `PENDING` to `PROCESSING` is enough to stop two charges for one booking. A payments table (attempts, provider references, refunds) is what a real system needs for reconciliation, but the brief asks for neither refunds nor payment history. Late payments are logged as needing a refund.

**Expired holds are reclaimed by reserve, and the sweeper only tidies up.**
Correctness never depends on a background job running on time. The cost is a slightly wider reserve query (it also matches `HELD` rows whose hold has passed).

### API and operations

**REST, not GraphQL.**
Five endpoints with fixed shapes. REST gives us HTTP status codes for each outcome, CDN caching of the availability endpoint, and a natural home for the `Idempotency-Key` header. GraphQL's flexible queries would buy nothing here.

**401 for a missing user, without a `WWW-Authenticate` header.**
The mock user header stands in for authentication, so a missing one is treated as unauthenticated. HTTP says a 401 should name an auth scheme; there isn't one to name. A real auth layer would fix this.

**The sweeper runs inside each API instance.**
No separate worker to deploy or monitor. `SKIP LOCKED` lets instances share the work safely. The cost is that sweeping scales with API instances rather than independently, which is fine for a light job like this one.

**No `/ready` endpoint or request-id plugin.**
Fastify already puts a request id on every log line, and Docker Compose starts the API after the migrate job succeeds and checks `/health`. Both would matter behind a real load balancer, so they're listed below.

### Frontend

**Counts per tier, not a seat map.**
The tier list shows how many tickets are left in each tier, and the system picks which tickets a buyer gets. This fits GA, which has no seats, and the counts can be cached at the CDN for everyone. The database already tracks every ticket individually, so a seat map for VIP and Front Row is a display and request-shape change, not a locking one. It's listed below.

**Polling every 3 seconds, not websockets.**
Polling is cacheable at the CDN, stateless on the server and simple to reason about. Pushing updates to 50k open sockets would need its own infrastructure, and counts that are a few seconds old are harmless because reserve is the real check.

**The countdown uses the server's clock.**
Each booking response carries `serverTime`; the client works out the difference from its own clock and counts down to the server's deadline. A laptop with the wrong time still shows the right countdown.

**Frontend tests cover pure helpers only.**
Money formatting, countdown maths, booking status display and reading sold-out details are tested. Components aren't, which avoided adding React Testing Library and jsdom. The risky logic lives in the API, which has 44 tests against a real database. A few browser tests would be the next step.

**Fixed mock users.**
A dropdown of three users can't send an invalid id, and it makes it easy to show that one user can't see another's booking. Switching user starts over, because bookings belong to one user.

## Future work

Roughly in priority order.

1. **Payment reconciliation and refunds.** Ask the provider about bookings stuck in `PROCESSING` (for example after a crash) and confirm or refund them. Refund payments that finish after their hold expired. Needs a payments table.
2. **Timeout on the payment call.** A provider that never answers currently leaves the booking `PROCESSING` until the hold expires.
3. **Real authentication** in place of the `x-user-id` header.
4. **Per-user limits and rate limiting**, so one account or script can't hold a whole tier.
5. **Waiting room** for large on-sales ([scaling](scaling.md#on-sale-spikes)).
6. **`/ready` and request ids** for running behind a load balancer and tracing requests across services.
7. **Metrics and alerts:** reserve rate, sold-out rate, p95 per endpoint, stuck `PROCESSING` bookings, sweeper lag.
8. **CDN caching** of the availability endpoint ([scaling](scaling.md#how-much-load-is-that)).
9. **Seat selection for VIP and Front Row.** Label the seats, show a seat map, and let reserve lock the exact seats chosen, returning 409 if one was just taken.
10. **Browser tests** for the checkout flow (sold out, decline and retry, expiry).