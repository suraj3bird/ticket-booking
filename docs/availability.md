# Availability and global users

Target: **99.99% availability**, which allows about **52 minutes of downtime a year**, or 4.3 minutes a month. Users book from anywhere in the world. As with [scaling](scaling.md), the production setup here is described, not built; the last section says exactly which parts exist in this repo.

## Where downtime comes from

4.3 minutes a month leaves no room for a manual step in any common failure. Each part needs to recover on its own, or keep working while another part is down.

| Part | Usual failures | What protects it |
| --- | --- | --- |
| Static frontend | Origin down | Served from a CDN; keeps working when everything behind it is down |
| API instances | Crash, bad host, deploy | Several instances across at least 3 availability zones behind a load balancer. Health checks remove a bad instance. Rolling deploys with graceful shutdown |
| Postgres primary | Host or zone failure | Managed Postgres with a synchronous standby in another zone and automatic failover (typically under a minute). No committed booking is lost |
| Whole region | Rare, but long | Asynchronous replica in a second region, promoted within minutes ([ADR 004](adr/004-global-design.md)) |
| Data loss or a bad migration | Human error | Continuous backups with point-in-time recovery. Migrations are numbered and each runs in its own transaction, so a failed one leaves nothing half-applied. In production they would add before they remove, so old and new API versions can run side by side during a deploy |
| Payment provider | Slow or down | Called with no lock held. A failure leaves the booking payable again; it can't block other buyers |

The most likely cause of downtime is our own deploys, not hardware. That's why rolling deploys, health checks and graceful shutdown come first.

## Failure scenarios

What the user sees, and what the code does about it.

**An API instance crashes or is replaced.**
The load balancer stops sending traffic to it. A request that was mid-transaction is rolled back by Postgres, so no ticket is left half-held. The browser can safely retry a reserve: the idempotency key returns the booking if the first attempt did commit. On a normal deploy, the instance gets SIGTERM, stops accepting new requests, finishes the ones in flight, stops the sweeper and closes its database pool before exiting.

**The database fails over in the middle of checkout.**
In-flight transactions fail and return 500. Nothing partial is committed. Reserve can be retried with the same key. A pay request that failed before its claim committed can be retried as normal. Connections get a 5-second connect timeout, so requests fail fast during the switch rather than hang.

**The database is slow.**
`statement_timeout` (5 s) ends a slow query, and `idle_in_transaction_session_timeout` (10 s) ends a transaction whose client went quiet, so a stuck request can't hold row locks for long. Pages keep showing availability from the CDN cache.

**The payment provider is slow or down.**
No database lock is held during the call, so other buyers are unaffected. If the provider errors, the booking goes back to `PENDING` and the user can retry while the hold lasts. A real deployment would also put a timeout on the provider call.

**The server crashes after the provider charged the card but before confirm.**
The booking stays `PROCESSING`. When the hold runs out, the sweeper marks it `EXPIRED` and the tickets go back on sale. The user was charged without getting tickets. A production system would ask the provider about bookings stuck in `PROCESSING` and either confirm or refund them. That reconciliation is future work; here, late payments are only logged.

**The sweeper stops.**
Nothing breaks. Reserve treats expired holds as free and confirm refuses expired tickets, so the sweeper only tidies up statuses.

**A whole region is lost.**
Bookings stop until the standby region is promoted, a few minutes at most. Browsing still works from the CDN. Up to a few seconds of the most recent writes may be lost, because cross-region replication is asynchronous. That's a trade-off: synchronous replication across regions would add its round trip to every booking.

## Global users

Summary of [ADR 004](adr/004-global-design.md):

- **One region takes all writes.** Reserve, pay and confirm go to one Postgres primary, so the locking needs no cross-region coordination. Accepting writes in several regions would mean two regions agreeing on every ticket, which is slower and much more complex.
- **Reads and the page are served near the user.** The frontend comes from a CDN. Availability counts are cached for 1–3 seconds; a slightly stale count is harmless because reserve is the real check.
- **Latency.** The furthest users add roughly 150–250 ms to reach the primary region. TLS ends close to them, saving handshake round trips. Booking stays under 500 ms at p95 ([scaling](scaling.md#p95-under-500-ms)).
- **Time.** Everything is stored in UTC. The hold countdown runs on the server's clock (`serverTime` in every booking response), because users' device clocks can be minutes off.

## What's built in this repo

| Built | Not built (described above) |
| --- | --- |
| `/health` liveness endpoint, used by the Docker healthcheck | `/ready` endpoint that checks the database; Docker waits on the migrate job instead |
| Graceful shutdown on SIGTERM: in-flight requests finish, sweeper stops, pool closes | Multiple zones, load balancer, rolling deploys |
| Connect, statement and idle-in-transaction timeouts on every connection | Managed Postgres with standby, cross-region replica, backups |
| Idempotent reserve and pay, so clients can retry safely | Request ids passed between services (Fastify's own request id is on every log line) |
| Expired holds reclaimable without the sweeper | Reconciliation with the payment provider; timeout on the provider call |
| Structured JSON logs | Metrics, alerting, tracing |
| `restart: unless-stopped` in Docker Compose | CDN and cache in front of the API |
