import type { z } from 'zod';
import type { BOOKING_STATUSES, ERROR_CODES, TIER_CODES } from './constants.js';
import type {
  bookingListResponseSchema,
  bookingResponseSchema,
  createBookingRequestSchema,
  errorResponseSchema,
  eventTiersResponseSchema,
  payBookingRequestSchema,
  tierAvailabilitySchema,
} from './schemas.js';

export type TierCode = (typeof TIER_CODES)[number];

export type ErrorCode = (typeof ERROR_CODES)[number];

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export type TierAvailability = z.infer<typeof tierAvailabilitySchema>;

export type EventTiersResponse = z.infer<typeof eventTiersResponseSchema>;

export type ErrorResponse = z.infer<typeof errorResponseSchema>;

export type CreateBookingRequest = z.infer<typeof createBookingRequestSchema>;

export type BookingResponse = z.infer<typeof bookingResponseSchema>;

export type BookingListResponse = z.infer<typeof bookingListResponseSchema>;

export type PayBookingRequest = z.infer<typeof payBookingRequestSchema>;
