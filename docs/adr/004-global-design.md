# ADR 004: Serving global users

Status: Accepted

## Context

Users book from any country. The targets are 99.99% availability (about 4.3 minutes of downtime a month) and booking p95 under 500ms, and double-booking is never acceptable. None of the multi-region setup is built in this project; this ADR records how the design would run in production.

## Options considered

1. **Everything in one region.** Simple and consistent, but distant users get higher latency and a region outage takes the whole system down.
2. **Writes accepted in every region** (multi-primary or a distributed SQL database). Writes are local, but two regions selling the same ticket must still agree, which means cross-region coordination on every reserve. It adds a lot of complexity and saves little latency on the hot path.
3. **Inventory split per region** (each region owns some of the tickets). Fast local writes, but one region can show sold out while another still has tickets, and moving stock between regions is its own problem.
4. **One primary region for writes, global reads and static files, a standby region for disasters.**

## Decision

Option 4.

**Writes.** Reserve, pay and confirm all go to one primary Postgres in one region. One writer keeps the locking from ADR 001 correct without any cross-region coordination.

**Reads and static files.**
- The frontend is static and served from a CDN close to each user.
- Availability counts are cached for 1 to 3 seconds (at the CDN or from read replicas). The UI polls every few seconds anyway, and a slightly stale count is harmless because the reserve request is the real check: if tickets are gone, it returns 409 and the UI updates.

**Availability.**
- API instances are stateless and run in at least 3 availability zones behind a load balancer, with health checks and graceful shutdown, so instances can fail or be replaced without errors.
- Postgres has a synchronous standby in another zone with automatic failover. Losing a zone loses no committed data.
- An asynchronous replica in a second region covers the loss of a whole region. It can be promoted within minutes, with at most a few seconds of recent writes lost.
- A connection pooler (e.g. PgBouncer) sits between the API and Postgres, so a traffic spike can't exhaust database connections.

**Latency.**
- A booking is one round trip from the browser to the API. The API talks to Postgres in the same region in a few milliseconds, and the transactions themselves take milliseconds.
- The furthest users add roughly 150 to 250ms of network time to the primary region. TLS ends at the CDN or a global load balancer near the user, which saves handshake time on the long path. This keeps p95 under 500ms.

**Time and money.**
- Timestamps are stored in UTC (`timestamptz`). The UI shows event times in the user's own time zone.
- The hold countdown uses the expiry and current time sent by the server. Users' device clocks can be minutes off, so they are never trusted.
- Prices are integer cents in USD, and totals are always computed on the server.

## Consequences

- Users far from the primary region wait longer on writes than nearby users, but stay within the latency target.
- Losing a zone is handled automatically. Losing the whole primary region stops bookings for a few minutes until the standby region takes over; browsing still works from the CDN and cache.
- One primary database limits write throughput. A single Postgres handles thousands of short transactions per second, which is enough for one concert going on sale. With many events, inventory could be split by event across databases, since a booking only touches one event.
- Big on-sale moments would also need rate limiting at the edge and possibly a virtual waiting room. Those are future work, discussed in [scaling](../scaling.md#on-sale-spikes).
