# API reference

All endpoints are under `/api` except `/health`. Requests and responses are JSON. Money is always in integer cents (USD), and times are ISO 8601 in UTC.

Request bodies, params and headers are validated with the Zod schemas in `packages/shared`, which the web app uses as well.

## Users

There is no login. Booking endpoints need an `x-user-id` header (1–64 letters, digits, `_` or `-`). If it is missing or malformed, the response is 401 `UNAUTHORIZED`. A user can only see and pay for their own bookings; another user's booking returns 404, so ids can't be probed.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/events/:id/tiers` | Event details, prices and live availability |
| POST | `/api/bookings` | Reserve tickets (hold them for 5 minutes) |
| GET | `/api/bookings` | The current user's bookings, newest first |
| GET | `/api/bookings/:id` | Current state of a booking |
| POST | `/api/bookings/:id/pay` | Pay for a held booking |
| GET | `/health` | Liveness: the process is up (does not touch the database) |

### GET /api/events/:id/tiers

```json
{
  "event": { "id": "d3140f45-…", "name": "Summer Concert", "startsAt": "2027-06-19T19:00:00.000Z" },
  "tiers": [
    { "code": "VIP", "priceCents": 10000, "available": 100 },
    { "code": "FRONT_ROW", "priceCents": 5000, "available": 200 },
    { "code": "GA", "priceCents": 1000, "available": 5000 }
  ]
}
```

`available` counts free tickets plus tickets whose hold has run out, so it is correct even if the sweeper is behind. Unknown event: 404.

### POST /api/bookings

Headers: `x-user-id`, `Idempotency-Key` (a UUID, required).

```json
{ "eventId": "d3140f45-…", "items": [{ "tier": "VIP", "qty": 2 }, { "tier": "GA", "qty": 3 }] }
```

- 1 to 3 items, each tier at most once, `qty` at least 1, and at most 10 tickets in the whole order.
- The order is all-or-nothing: if any tier is short, nothing is held.
- **201** with the booking when it is new. **200** with the same booking when the same key and body are sent again.

| Status | Code | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Bad body, missing or malformed `Idempotency-Key`, or a tier the event doesn't sell |
| 401 | `UNAUTHORIZED` | Missing or malformed `x-user-id` |
| 404 | `NOT_FOUND` | Unknown event |
| 409 | `SOLD_OUT` | Not enough tickets; `details: { tier, requested, available }` |
| 422 | `IDEMPOTENCY_MISMATCH` | Same key reused with a different body |

### Booking response

Returned by every booking endpoint (a list of them for `GET /api/bookings`).

```json
{
  "id": "6f1c…",
  "eventId": "d3140f45-…",
  "status": "PENDING",
  "items": [{ "tier": "VIP", "qty": 2, "unitPriceCents": 10000 }],
  "totalCents": 20000,
  "holdExpiresAt": "2026-12-14T10:05:00.000Z",
  "createdAt": "2026-12-14T10:00:00.000Z",
  "serverTime": "2026-12-14T10:00:00.000Z"
}
```

`status` is one of:

| Status | Meaning |
| --- | --- |
| `PENDING` | Tickets are held; waiting for payment |
| `PROCESSING` | A payment is in progress |
| `CONFIRMED` | Paid; tickets are sold |
| `EXPIRED` | The hold ran out before payment completed; tickets went back on sale |

`serverTime` lets a client run the hold countdown on the server's clock rather than its own.

### GET /api/bookings

Header: `x-user-id`. **200** with `{ "bookings": [ … ] }`: the user's own bookings, newest first, at most 50. Never includes other users' bookings.

A `PENDING` booking whose `holdExpiresAt` has passed is shown as expired by the web app even before the sweeper marks it `EXPIRED`.

### GET /api/bookings/:id

Header: `x-user-id`. **200** with the booking, or 404 if it doesn't exist or belongs to another user.

### POST /api/bookings/:id/pay

Header: `x-user-id`. Body: `{ "simulate": "success" | "fail" }`, which drives the simulated payment provider.

Safe to retry: a booking is never charged twice.

| Status | Code | When |
| --- | --- | --- |
| 200 | | Paid; booking is `CONFIRMED`. Also returned, with no new charge, if it was already confirmed |
| 402 | `PAYMENT_FAILED` | Card declined. The hold is kept; retry before `details.holdExpiresAt` |
| 404 | `NOT_FOUND` | No such booking for this user |
| 409 | `PAYMENT_IN_PROGRESS` | Another payment for this booking is running |
| 410 | `HOLD_EXPIRED` | The hold ran out, before or during payment |

## Errors

Every error has the same shape:

```json
{ "error": { "code": "SOLD_OUT", "message": "Only 3 VIP tickets left", "details": { "tier": "VIP", "requested": 5, "available": 3 } } }
```

| Code | HTTP |
| --- | --- |
| `VALIDATION_ERROR` | 400 |
| `BAD_REQUEST` | 400 (malformed JSON and similar) |
| `UNAUTHORIZED` | 401 |
| `PAYMENT_FAILED` | 402 |
| `NOT_FOUND` | 404 (also unknown routes) |
| `SOLD_OUT` | 409 |
| `PAYMENT_IN_PROGRESS` | 409 |
| `HOLD_EXPIRED` | 410 |
| `IDEMPOTENCY_MISMATCH` | 422 |
| `INTERNAL_ERROR` | 500 (details are logged, never returned) |

Validation errors list what failed: `details: { in: "body", issues: [{ path: "/items/0/qty", message: "Too big: expected number to be <=10" }] }`.
