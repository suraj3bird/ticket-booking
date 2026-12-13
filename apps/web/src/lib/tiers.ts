import type { TierCode } from '@ticket-booking/shared';

export const TIER_LABELS: Record<TierCode, string> = {
  VIP: 'VIP',
  FRONT_ROW: 'Front Row',
  GA: 'General Admission',
};

/** At or below this many left, a tier shows "Only N left". */
export const LOW_STOCK_THRESHOLD = 10;
