import { TIER_CODES, type TierCode } from '@ticket-booking/shared';
import type { ApiError } from '../../api/client';

export interface SoldOutDetails {
  tier: TierCode;
  available: number;
}

/** Reads the tier and remaining count from a 409 SOLD_OUT error. */
export function readSoldOut(error: ApiError): SoldOutDetails | undefined {
  if (error.code !== 'SOLD_OUT') return undefined;
  const { tier, available } = error.details;
  const knownTier = TIER_CODES.find((code) => code === tier);
  if (!knownTier || typeof available !== 'number') return undefined;
  return { tier: knownTier, available };
}
