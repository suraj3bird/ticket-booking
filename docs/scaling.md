# Scaling and performance

Targets: **1M daily active users, 50k at the same time, booking p95 under 500 ms.** None of the infrastructure below is built in this project. This page explains how the current design would get there and where it would need to change. [ADR 004](adr/004-global-design.md) covers the multi-region side.

## How much load is that?

The numbers below are rough on purpose. They show which requests matter, not exact capacity.

**A normal day.** 1M users making ~20 API calls each is 20M calls a day, about 230 per second on average. Allow 10× for the busiest hour: ~2,300 per second, nearly all of them reads.

**An on-sale moment** is the real test: 50k people on the page when tickets go live.

| Request | Rate | Where it's served |
| --- | --- | --- |
| Page and assets | One load per user | CDN; never reaches the API |
| Tier availability (`GET …/tiers`, refreshed every 3 s) | 50,000 / 3 s ≈ **17,000/s** | CDN with a 1–2 s cache: the API sees about one request per second per CDN location |
| Reserve (`POST /bookings`) | If 50k users click within a minute: ~800/s on average, **a few thousand per second** in the first seconds | API and Postgres primary |
| Pay and confirm | Capped by stock: this concert has 5,300 tickets, so a few thousand payments spread over minutes | API and Postgres primary |
| Booking status (`GET /bookings/:id`) | Once per checkout, plus a 1 s refresh only while a payment is in progress | API |

Two conclusions:

- **Reads are the volume, and they're cacheable.** The availability count can be 1–2 seconds stale without harm, because reserve is the real check: if tickets are gone, it returns 409 and the UI corrects itself.
- **Writes are the hard part, and they're bounded.** The number of successful reserves can't exceed the stock. The many failed attempts are cheap (see below).

## API tier

- The API holds no state: no sessions, no in-memory holds, no sticky routing. Any instance can serve any request, so it scales by adding instances behind a load balancer.
- Each instance keeps a small connection pool (10 connections). With many instances, a pooler such as **PgBouncer** in transaction mode sits in front of Postgres, so 50 instances don't mean 500 database connections. Our transactions don't depend on session state. The per-connection `statement_timeout` and `idle_in_transaction_session_timeout` would move to the database role, since transaction pooling doesn't keep connection settings.
- The sweeper runs inside every instance. It uses `SKIP LOCKED`, so extra instances share the work rather than repeat it.

## Database

All writes go to one Postgres primary. That is a deliberate choice: one writer keeps the locking correct without any cross-region coordination ([ADR 004](adr/004-global-design.md)).

**How much can one primary take?** A reserve is one short transaction of a handful of indexed statements, a few milliseconds of work. A single well-sized Postgres handles thousands of such transactions per second. Our laptop load test, with Postgres and the API sharing one machine in Docker, already did 1,400 successful holds per second and 3,300 requests per second under contention.

**What happens on a hot tier?** Everyone wants the same 100 VIP tickets. Without `SKIP LOCKED`, buyers would queue on the same rows, and latency would climb with the queue. With it, each buyer takes rows nobody else has locked, or finds none and gets a 409 at once. In the contended load test, 1,900 losing buyers made the run faster, not slower (p95 95 ms). Sold-out answers are the cheapest requests in the system.

**When one primary isn't enough:**

1. **Split by event.** A booking only ever touches one event's tickets, so events can live on different databases with no cross-database transactions. This scales with the number of concurrent on-sales.
2. **Batch allocation for very large tiers.** One row per ticket is fine into the millions. For a single tier with hundreds of thousands of seats on sale at once, tickets could be handed to the API in small blocks, trading a little fairness for fewer locks.
3. **Read replicas** for anything that doesn't need the latest data (reporting, history). Availability counts are better served by the CDN cache.

## On-sale spikes

Caching and `SKIP LOCKED` handle tens of thousands of users. For bigger launches, the extra pieces are:

- **A waiting room** in front of checkout that admits users at a rate the database can sustain, and tells everyone else their place in the queue. This turns a spike into a steady flow, and it is also fairer than whoever's request lands first.
- **Rate limits** per user and per IP at the edge, so scripts can't flood reserve.
- **Per-user limits** on how many tickets one person can hold, so a few accounts can't hold the whole tier for 5 minutes.

These are listed in [future work](trade-offs.md#future-work).

## p95 under 500 ms

What we measured at the API, on a laptop through nginx and Docker networking:

| Run | p50 | p95 | p99 |
| --- | --- | --- | --- |
| 1,000 reserves, 100 at a time | 63 ms | 146 ms | 193 ms |
| 2,000 buyers for 100 VIP, 200 at a time | 54 ms | 95 ms | 122 ms |

What a real user adds:

- **Network distance.** The furthest users add roughly 150–250 ms to reach the primary region. TLS ends at a CDN or global load balancer close to them, which saves handshake round trips on the long path ([ADR 004](adr/004-global-design.md)).
- **Total:** about 150 ms at the server plus up to 250 ms on the network stays under 500 ms.

What keeps it there:

- Transactions are short and never wait on the payment provider, or on another buyer's lock.
- Every hot query uses an index: tickets by `(tier_id, status, id)`, bookings by `(user_id, idempotency_key)` and by expiry.
- `statement_timeout` (5 s) caps a slow query; a single bad request can't hold a connection for long.

**One exception: paying.** The pay request waits for the payment provider. Our simulated provider takes 300 ms; a real one can take a second or more. Our share of the pay request is two short transactions (a few milliseconds each), and the UI shows "Processing payment" while it waits. The 500 ms target applies to the parts we control.
