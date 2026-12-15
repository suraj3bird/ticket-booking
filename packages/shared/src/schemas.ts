import { z } from 'zod';
import {
  BOOKING_STATUSES,
  ERROR_CODES,
  MAX_TICKETS_PER_ORDER,
  PAYMENT_SIMULATIONS,
  TIER_CODES,
} from './constants.js';

export const tierCodeSchema = z.enum(TIER_CODES);

export const tierAvailabilitySchema = z.object({
  code: tierCodeSchema,
  priceCents: z.number().int().positive(),
  available: z.number().int().nonnegative(),
});

export const eventSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  startsAt: z.iso.datetime(),
});

export const eventTiersResponseSchema = z.object({
  event: eventSummarySchema,
  tiers: z.array(tierAvailabilitySchema),
});

export const createBookingRequestSchema = z.object({
  eventId: z.uuid(),
  items: z
    .array(
      z.object({
        tier: tierCodeSchema,
        qty: z.number().int().min(1).max(MAX_TICKETS_PER_ORDER),
      }),
    )
    .min(1)
    .max(TIER_CODES.length)
    .refine((items) => new Set(items.map((item) => item.tier)).size === items.length, {
      message: 'Each tier can only appear once',
    })
    .refine((items) => items.reduce((sum, item) => sum + item.qty, 0) <= MAX_TICKETS_PER_ORDER, {
      message: `At most ${MAX_TICKETS_PER_ORDER} tickets per order`,
    }),
});

export const bookingStatusSchema = z.enum(BOOKING_STATUSES);

export const bookingResponseSchema = z.object({
  id: z.uuid(),
  eventId: z.uuid(),
  status: bookingStatusSchema,
  items: z.array(
    z.object({
      tier: tierCodeSchema,
      qty: z.number().int().positive(),
      unitPriceCents: z.number().int().positive(),
    }),
  ),
  totalCents: z.number().int().positive(),
  holdExpiresAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
  // Lets the client run the hold countdown without trusting its own clock.
  serverTime: z.iso.datetime(),
});

export const bookingListResponseSchema = z.object({
  bookings: z.array(bookingResponseSchema),
});

export const payBookingRequestSchema = z.object({
  simulate: z.enum(PAYMENT_SIMULATIONS),
});

export const errorResponseSchema = z.object({
  error: z.object({
    code: z.enum(ERROR_CODES),
    message: z.string(),
    details: z.record(z.string(), z.unknown()),
  }),
});
