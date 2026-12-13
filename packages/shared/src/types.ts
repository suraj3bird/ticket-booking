import type { z } from 'zod';
import type { ERROR_CODES, TIER_CODES } from './constants.js';
import type {
  errorResponseSchema,
  eventTiersResponseSchema,
  tierAvailabilitySchema,
} from './schemas.js';

export type TierCode = (typeof TIER_CODES)[number];

export type ErrorCode = (typeof ERROR_CODES)[number];

export type TierAvailability = z.infer<typeof tierAvailabilitySchema>;

export type EventTiersResponse = z.infer<typeof eventTiersResponseSchema>;

export type ErrorResponse = z.infer<typeof errorResponseSchema>;
