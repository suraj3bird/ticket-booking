# Concert Ticket Booking

A small ticket booking app for a single concert with three tiers (VIP, Front Row, GA).
The main goal is to never sell the same ticket twice, even when many users book at the same time.

- `apps/api`: Node.js + TypeScript API (Fastify, raw SQL on Postgres)
- `apps/web`: React + TypeScript frontend (Vite, TanStack Query)
- `packages/shared`: Zod schemas, types and constants used by both
- `scripts/load-test.ts`: burst of parallel bookings with an oversell check
- `docs/`: design notes, decision records and diagrams (see [Documentation](#documentation))

## Quick start (Docker only)

```bash
docker compose up --build
```

Open http://localhost:8080. This starts Postgres, runs the migrations and seed, then starts the API and the web app (served by nginx, which forwards `/api` to the API). Nothing else needs to be installed.

To see a hold expire without waiting 5 minutes:

```bash
HOLD_TTL_SECONDS=60 docker compose up --build
```

Stop with `docker compose down`; add `-v` to also delete the database.

## Assumptions

- One concert is seeded; the schema supports many events.
- Stock: VIP 100 at $100, Front Row 200 at $50, GA 5,000 at $10.
- Prices are stored and computed on the server in integer cents. Display currency is USD only.
- One order can mix tiers and is all-or-nothing: if any tier is short, nothing is held.
- Tickets are shown as live counts per tier. Each ticket is still tracked as its own row in the database; the UI just doesn't draw a seat map.
- At most 10 tickets per order, across all tiers. A user can place more than one order;
- Reserving holds tickets for 5 minutes (`HOLD_TTL_SECONDS`). After that they go back on sale.
- A declined card keeps the hold, so the user can retry until it runs out.
- There is no login. The user is picked from a dropdown (alice, bob, carol) and sent as an `x-user-id` header.
- Payment is simulated (`success` or `fail`) behind a `PaymentGateway` interface, with a 300 ms delay. There are no refunds; a payment that finishes after its hold expired is logged as needing one.

## How double-booking is prevented

Full write-up, with every race and the test that covers it: [docs/concurrency.md](docs/concurrency.md).

- **One row per ticket.** Selling a ticket means changing its row, and a Postgres row lock lets only one transaction do that at a time.
- **`SELECT … FOR UPDATE SKIP LOCKED`** when reserving. Each buyer locks free rows nobody else holds; concurrent buyers skip locked rows instead of waiting, so a sold-out answer comes back at once. The locking SQL is commented in [booking.repository.ts](apps/api/src/modules/booking/booking.repository.ts).
- **All-or-nothing.** A whole order is one short transaction. If any tier is short, it rolls back and nothing is held. Tiers are always locked in the same order, so two mixed orders can't each grab half of what the other needs.
- **Hold, then pay, then confirm.** Tickets are held for 5 minutes. Payment runs with no lock held, and a conditional update to `PROCESSING` makes sure a booking is charged at most once. Confirm only sells tickets whose hold is still valid.
- **Idempotency keys.** The client sends one key per checkout attempt; `UNIQUE (user_id, idempotency_key)` turns retries and double clicks into the same booking.
- **The database has the last word.** CHECK and UNIQUE constraints tie each ticket to at most one booking, so a bug in the app would fail a transaction rather than sell a ticket twice.

Tested against a real Postgres: 200 users racing for 10 tickets get exactly 10 sales, and a load test of 2,000 buyers for 100 VIP tickets sold exactly 100.

## Scale and performance

Target: 1M daily users, 50k at once, booking p95 under 500 ms. Details: [docs/scaling.md](docs/scaling.md).

- **Reads are the volume.** 50k users refreshing availability every 3 seconds is about 17k requests/s. That response is cached for 1–2 seconds at a CDN; a slightly stale count is harmless because reserving is the real check.
- **Writes are bounded by stock** and short: a reserve is one transaction of a few milliseconds, and losing buyers get a 409 without waiting on anyone's lock.
- **The API holds no state**, so it scales by adding instances. A connection pooler (PgBouncer) keeps the database's connection count flat.
- **One Postgres primary takes all writes**, which keeps locking simple. Beyond one primary, events can be split across databases, since a booking only touches one event.
- **On-sale spikes** get a waiting room and rate limits at the edge.
- **p95:** measured 95–146 ms at the API on a laptop under load. The furthest users add about 150–250 ms of network time, which stays under 500 ms.

## Availability and global users

Target: 99.99%, about 52 minutes of downtime a year. Details: [docs/availability.md](docs/availability.md) and [ADR 004](docs/adr/004-global-design.md).

- **API instances in at least 3 availability zones** behind a load balancer, with health checks, rolling deploys and graceful shutdown (built: in-flight requests finish on SIGTERM).
- **Postgres with a synchronous standby** in another zone and automatic failover, so losing a zone loses no committed booking. Backups with point-in-time recovery.
- **Failures are safe to retry.** A crashed request rolls back; reserve and pay can be retried without double-holding or double-charging. Expired holds are reclaimed by reserve itself, so nothing depends on a background job being on time.
- **One region takes writes**, so selling a ticket never needs cross-region agreement. The page and availability counts are served from a CDN near each user, and a replica in a second region can be promoted if the primary region is lost.
- **Time is the server's.** Everything is stored in UTC, and the hold countdown uses the server's clock, not the user's device.

## Key decisions and trade-offs

The full list, with what each choice cost: [docs/trade-offs.md](docs/trade-offs.md).

- **Postgres row locks over an in-memory or Redis lock:** the data and the lock live in one place, so they can't disagree.
- **One row per ticket over a counter per tier:** spreads lock contention and gives each ticket an owner, at the cost of more rows.
- **`SKIP LOCKED` over waiting for locks:** fast answers under contention; tickets aren't handed out in strict arrival order.
- **Raw SQL over an ORM:** the locking and transaction boundaries are visible to reviewers.
- **REST over GraphQL:** HTTP status codes per outcome, CDN caching, and a natural place for the idempotency key.
- **A declined card keeps the hold:** the user can retry until it expires instead of losing their tickets to a typo.
- **No refunds:** No refund policy as of now.
- **Polling over websockets:** cacheable and stateless; counts a few seconds old are fine.

## Documentation


Concert Ticket Booking architecture board on [Miro](https://miro.com/app/board/uXjVECsBpGs=/?share_link_id=688026993704).


## Prerequisites for development

- Node.js 24 (see `.nvmrc`)
- pnpm 11 (`corepack enable` picks the right version from `package.json`)
- Docker, for Postgres

## Running locally for development

```bash
pnpm install
cp .env.example .env
pnpm build                    # builds the shared package the apps depend on

docker compose up -d --wait db
pnpm --filter api migrate     # create tables
pnpm --filter api seed        # one concert: VIP 100 @ $100, Front Row 200 @ $50, GA 5000 @ $10

pnpm --filter api dev         # API on http://localhost:3000
pnpm --filter web dev         # web on http://localhost:5173
```

The web dev server forwards `/api` requests to the API, so open http://localhost:5173.

Postgres is exposed on port **5433**, not 5432, so it doesn't clash with a Postgres already installed on your machine.

To start over with an empty database:

```bash
docker compose down -v
docker compose up -d --wait db
pnpm --filter api migrate && pnpm --filter api seed
```

## Tests

Needs Node 24, pnpm 11 and Docker running. The API tests start their own throwaway Postgres in Docker (Testcontainers), so no database setup is needed and your data is never touched.

```bash
pnpm install
pnpm build    # the apps import the built shared package
pnpm test     # 44 API tests + 20 web tests, about 10 seconds once the Postgres image is pulled
```

What the API tests prove, against a real Postgres (the locking is Postgres behaviour, so it is never mocked):

| Test file | What it shows |
| --- | --- |
| `concurrency.test.ts` | 200 users race for 10 tickets: exactly 10 win, 190 get 409, no ticket is linked to two bookings. Mixed multi-tier orders don't block each other |
| `idempotency.test.ts` | The same request sent 5 times at once makes one booking; the same key with a different body gets 422 |
| `pay.test.ts` | Two payments at once give one charge and one 409; paying twice never charges twice; a declined card keeps the hold |
| `hold-expiry.test.ts` | Expired holds can be taken by others; paying after or during expiry gets 410 without selling the tickets |
| `sweeper.test.ts` | Only overdue bookings are expired, and tickets another booking took are left alone |
| `reserve.test.ts`, `my-bookings.test.ts`, `catalog.test.ts` | Endpoint behaviour: all-or-nothing orders, a user's own bookings only, availability counts |
| `booking-order.test.ts`, `booking-request.test.ts` | Pricing, request hashing and validation (including the 10-tickets-per-order limit) |

The web tests (`apps/web/src/**/*.test.ts`) cover money formatting, the hold countdown, booking status display and sold-out details.

Run part of the suite:

```bash
pnpm --filter api test                # API only
pnpm --filter web test                # web only
pnpm --filter api test concurrency    # one file, matched by name
```

[docs/concurrency.md](docs/concurrency.md#how-we-know-it-works) lists the bugs we put in on purpose to check that these tests catch them.

### Load test

Fires many parallel bookings at the running app and checks that nothing was oversold:

```bash
docker compose up --build -d --wait
pnpm build    # if you haven't already
pnpm load-test --requests 2000 --concurrency 200 --tier VIP
```

Expected: 100 requests get 201, the other 1,900 get 409, and the last line reads `Inventory 100 before, 0 after, 100 held by successful requests: consistent`. The run holds tickets in the database, so reset afterwards with `docker compose down -v`.

### Results

Latest run on a laptop (Apple Silicon, Docker Desktop):

| Suite | Result | Time |
| --- | --- | --- |
| API | 44 of 44 passed (10 files) | 5.3 s |
| Web | 20 of 20 passed (4 files) | 0.2 s |

Key checks from that run:

| Check | Outcome | Time |
| --- | --- | --- |
| 200 users race for 10 GA tickets | 10 got 201, 190 got 409, no ticket in two bookings | 172 ms |
| Multi-tier orders racing in opposite order | No deadlock, every order finished | 70 ms |
| Same booking request sent 5 times at once | One booking created | 112 ms |
| Two payments for one booking at once | One charge, the other got 409 | 97 ms |
| Payment after the hold ran out | 410, no charge, tickets not sold | 51 ms |

To check the tests catch real bugs, we broke the code on purpose 8 times (removed the row lock, skipped the idempotency hash, let payment skip its checks, and so on). All 8 are caught by the current tests (one needed a new test first). Removing the row lock let 43 of 200 buyers "get" one of only 10 tickets. The full list is in [docs/concurrency.md](docs/concurrency.md#how-we-know-it-works).

Load test against the full Docker stack:

| Run | Result | p50 | p95 | p99 |
| --- | --- | --- | --- | --- |
| 1,000 requests for GA, 100 at a time | 1,000 held, 1,406 requests/s | 63 ms | 146 ms | 193 ms |
| 2,000 buyers for 100 VIP, 200 at a time | 100 held, 1,900 sold out, 3,341 requests/s | 54 ms | 95 ms | 122 ms |

Both runs ended with inventory matching the successful requests exactly, and p95 stayed well under the 500 ms target. The contended run is faster: with `SKIP LOCKED`, losing buyers get their 409 straight away instead of waiting on a lock.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm build` | Build all packages |
| `pnpm test` | Run all tests (needs Docker) |
| `pnpm typecheck` | Type-check all packages, tests and scripts |
| `pnpm lint` | Run ESLint |
| `pnpm format` | Format code with Prettier |
| `pnpm format:check` | Check formatting without changing files |
| `pnpm --filter api migrate` | Apply pending database migrations |
| `pnpm --filter api seed` | Create the default concert (skips if it exists) |
| `pnpm load-test` | Burst of parallel reserve requests against a running stack; prints latency and checks for overselling. Options: `--url`, `--requests`, `--concurrency`, `--tier`, `--qty` |
