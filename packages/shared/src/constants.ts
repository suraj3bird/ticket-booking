export const TIER_CODES = ['VIP', 'FRONT_ROW', 'GA'] as const;

// Across all tiers in one order, so a single order can't take a big share of the stock.
export const MAX_TICKETS_PER_ORDER = 10;

// The single seeded concert. The schema supports more events.
export const DEFAULT_EVENT_ID = 'd3140f45-424a-41dd-ba45-638f7ae507c4';

// Every `error.code` the API can return. The web app maps these to messages.
export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'BAD_REQUEST',
  'UNAUTHORIZED',
  'NOT_FOUND',
  'SOLD_OUT',
  'PAYMENT_FAILED',
  'PAYMENT_IN_PROGRESS',
  'HOLD_EXPIRED',
  'IDEMPOTENCY_MISMATCH',
  'INTERNAL_ERROR',
] as const;

export const BOOKING_STATUSES = ['PENDING', 'PROCESSING', 'CONFIRMED', 'EXPIRED'] as const;

// Payment is simulated; the client picks the outcome.
export const PAYMENT_SIMULATIONS = ['success', 'fail'] as const;
