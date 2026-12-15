CREATE TABLE events (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  starts_at  timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ticket_tiers (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id    uuid NOT NULL REFERENCES events (id),
  code        text NOT NULL CHECK (code IN ('VIP', 'FRONT_ROW', 'GA')),
  price_cents integer NOT NULL CHECK (price_cents > 0),
  total_qty   integer NOT NULL CHECK (total_qty > 0),
  UNIQUE (event_id, code)
);

CREATE TABLE bookings (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         text NOT NULL,
  event_id        uuid NOT NULL REFERENCES events (id),
  idempotency_key uuid NOT NULL,
  request_hash    text NOT NULL,
  status          text NOT NULL
                  CHECK (status IN ('PENDING', 'PROCESSING', 'CONFIRMED', 'EXPIRED')),
  total_cents     integer NOT NULL CHECK (total_cents > 0),
  hold_expires_at timestamptz NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  -- A retried request with the same key finds this row instead of booking twice.
  UNIQUE (user_id, idempotency_key)
);

CREATE TABLE booking_items (
  booking_id       uuid NOT NULL REFERENCES bookings (id),
  tier_id          bigint NOT NULL REFERENCES ticket_tiers (id),
  -- Upper bound matches MAX_TICKETS_PER_ORDER in packages/shared.
  qty              integer NOT NULL CHECK (qty BETWEEN 1 AND 10),
  unit_price_cents integer NOT NULL CHECK (unit_price_cents > 0),
  PRIMARY KEY (booking_id, tier_id)
);

-- One row per ticket. A ticket can only point at one booking, so it can't be sold twice.
CREATE TABLE tickets (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tier_id    bigint NOT NULL REFERENCES ticket_tiers (id),
  status     text NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE', 'HELD', 'SOLD')),
  booking_id uuid REFERENCES bookings (id),
  held_until timestamptz,
  -- Catches app bugs such as a HELD ticket with no booking or no expiry.
  CONSTRAINT tickets_status_fields CHECK (
    (status = 'AVAILABLE' AND booking_id IS NULL AND held_until IS NULL)
    OR (status = 'HELD' AND booking_id IS NOT NULL AND held_until IS NOT NULL)
    OR (status = 'SOLD' AND booking_id IS NOT NULL)
  )
);

-- Reserve: free tickets of a tier in id order, without a sort.
CREATE INDEX tickets_tier_status_id_idx ON tickets (tier_id, status, id);

-- Confirm and release: find a booking's tickets.
CREATE INDEX tickets_booking_id_idx ON tickets (booking_id) WHERE booking_id IS NOT NULL;

-- Sweeper: active bookings whose hold has passed.
CREATE INDEX bookings_active_hold_idx ON bookings (hold_expires_at)
  WHERE status IN ('PENDING', 'PROCESSING');
