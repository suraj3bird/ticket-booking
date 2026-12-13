import { createHash } from 'node:crypto';
import type { CreateBookingRequest, TierCode } from '@ticket-booking/shared';
import { ValidationError } from '../../errors.js';

export interface PricedTier {
  id: string;
  code: TierCode;
  priceCents: number;
}

export interface OrderLine {
  tierId: string;
  tier: TierCode;
  qty: number;
  unitPriceCents: number;
}

// Same items in a different sequence must hash the same, so items are sorted first.
export function hashRequest(request: CreateBookingRequest): string {
  const items = [...request.items].sort((a, b) => a.tier.localeCompare(b.tier));
  return createHash('sha256')
    .update(JSON.stringify({ eventId: request.eventId, items }))
    .digest('hex');
}

/**
 * Prices the request from the event's tiers. `tiers` must be in id order: the lines
 * come out in that order, which is the order every transaction locks tiers in.
 */
export function buildOrderLines(tiers: PricedTier[], request: CreateBookingRequest): OrderLine[] {
  const qtyByTier = new Map(request.items.map((item) => [item.tier, item.qty]));
  const lines = tiers.flatMap((tier) => {
    const qty = qtyByTier.get(tier.code);
    return qty === undefined
      ? []
      : [{ tierId: tier.id, tier: tier.code, qty, unitPriceCents: tier.priceCents }];
  });
  if (lines.length !== request.items.length) {
    throw new ValidationError('A requested tier is not sold for this event');
  }
  return lines;
}

export function orderTotalCents(lines: OrderLine[]): number {
  return lines.reduce((sum, line) => sum + line.qty * line.unitPriceCents, 0);
}
