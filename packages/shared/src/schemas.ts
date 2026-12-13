import { z } from 'zod';
import { ERROR_CODES, TIER_CODES } from './constants.js';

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

export const errorResponseSchema = z.object({
  error: z.object({
    code: z.enum(ERROR_CODES),
    message: z.string(),
    details: z.record(z.string(), z.unknown()),
  }),
});
