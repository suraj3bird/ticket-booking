export const TIER_CODES = ['VIP', 'FRONT_ROW', 'GA'] as const;

export const MAX_QTY_PER_TIER = 10;

// The single seeded concert. The schema supports more events.
export const DEFAULT_EVENT_ID = 'd3140f45-424a-41dd-ba45-638f7ae507c4';

// Every `error.code` the API can return. The web app maps these to messages.
export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'BAD_REQUEST',
  'NOT_FOUND',
  'INTERNAL_ERROR',
] as const;
