# Architecture

The decisions behind these diagrams are in [docs/adr](adr/).

![Production architecture](images/architecture.svg)

Also as a [PNG](images/architecture.png). The diagrams below give the same picture in more detail, plus the main request flows.

## Components

How it would run in production. What runs locally is [below](#local-stack-docker-compose).

```mermaid
flowchart LR
  user[Browser]
  cdn[CDN<br/>static web app]
  lb[Load balancer]
  pool[Connection pooler]
  primary[(Postgres primary)]
  standby[(Standby<br/>other zone)]
  replica[(Replica<br/>second region)]

  subgraph apis[API instances, stateless, 3+ zones]
    api1[API + sweeper]
    api2[API + sweeper]
  end

  user --> cdn
  user -->|/api| lb
  lb --> api1
  lb --> api2
  api1 --> pool
  api2 --> pool
  pool --> primary
  primary -->|sync| standby
  primary -->|async| replica
```

Every write goes to the single primary, so ticket locking never needs cross-region coordination ([ADR 004](adr/004-global-design.md)).

## Local stack (Docker Compose)

What `docker compose up --build` starts. Only the web app is published on the host.

```mermaid
flowchart LR
  user[Browser<br/>localhost:8080]
  web[web<br/>nginx: static app,<br/>proxies /api]
  api[api<br/>Fastify + sweeper]
  migrate[migrate<br/>migrations + seed,<br/>runs once]
  db[(db<br/>Postgres 18)]

  user --> web
  web -->|/api| api
  api --> db
  migrate --> db
  migrate -.->|must succeed before| api
```

For development, `pnpm` runs the API and the Vite dev server on the host instead, against the same `db` service on port 5433.

## Reserve: two users, one ticket left

```mermaid
sequenceDiagram
  participant A as User A
  participant B as User B
  participant API
  participant DB as Postgres

  A->>API: POST /api/bookings (VIP x1)
  B->>API: POST /api/bookings (VIP x1)
  API->>DB: A: BEGIN, insert booking
  API->>DB: A: SELECT tickets FOR UPDATE SKIP LOCKED
  DB-->>API: A: ticket 42 (now locked by A)
  API->>DB: B: BEGIN, insert booking
  API->>DB: B: SELECT tickets FOR UPDATE SKIP LOCKED
  DB-->>API: B: no rows (ticket 42 is skipped)
  API->>DB: B: ROLLBACK
  API-->>B: 409 SOLD_OUT
  API->>DB: A: mark ticket 42 HELD, COMMIT
  API-->>A: 201 PENDING, holdExpiresAt
```

B never waits for A's lock. It skips the locked row, finds nothing else and gets a 409 straight away ([ADR 001](adr/001-locking.md)).

## Pay and confirm

```mermaid
sequenceDiagram
  participant U as User
  participant API
  participant DB as Postgres
  participant GW as Payment gateway

  U->>API: POST /api/bookings/:id/pay
  API->>DB: set PROCESSING if PENDING and hold not expired
  alt no row updated
    API-->>U: 200 if CONFIRMED, 409 if PROCESSING, 410 if expired
  else claimed
    Note over API,DB: no transaction or lock held from here
    API->>GW: charge
    alt payment failed
      API->>DB: set back to PENDING
      API-->>U: 402 PAYMENT_FAILED, retry while the hold lasts
    else payment succeeded
      API->>DB: BEGIN, lock booking (still PROCESSING?)
      API->>DB: lock its tickets whose hold is still valid
      alt every ordered ticket locked
        API->>DB: tickets SOLD, booking CONFIRMED, COMMIT
        API-->>U: 200 CONFIRMED
      else hold ran out or sweeper expired it
        API->>DB: release remaining tickets, booking EXPIRED, COMMIT
        API-->>U: 410 HOLD_EXPIRED, charge logged for refund
      end
    end
  end
```

Only one pay request can move a booking to `PROCESSING`, so a booking is never charged twice ([ADR 002](adr/002-hold-pay-confirm.md)). Confirm and the sweeper both lock the booking row before its tickets, so they can't deadlock ([concurrency](concurrency.md#lock-order-between-confirm-and-the-sweeper)).

## Booking status

```mermaid
stateDiagram-v2
  [*] --> PENDING: reserve
  PENDING --> PROCESSING: pay request accepted
  PROCESSING --> CONFIRMED: payment ok, hold still valid
  PROCESSING --> PENDING: payment failed
  PROCESSING --> EXPIRED: hold ran out before confirm
  PENDING --> EXPIRED: hold ran out
  CONFIRMED --> [*]
  EXPIRED --> [*]
```

Tickets follow a simpler path: `AVAILABLE` to `HELD` on reserve, `HELD` to `SOLD` on confirm, and `HELD` back to `AVAILABLE` when a hold expires.
