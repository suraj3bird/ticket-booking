import { TIER_CODES, type CreateBookingRequest, type TierCode } from '@ticket-booking/shared';
import { useState } from 'react';

export type CartQuantities = Partial<Record<TierCode, number>>;

export interface Cart {
  quantities: CartQuantities;
  /** Request items in a fixed tier order, without zero lines. */
  items: CreateBookingRequest['items'];
  totalQty: number;
  setQty: (tier: TierCode, qty: number) => void;
}

export function useCart(): Cart {
  const [quantities, setQuantities] = useState<CartQuantities>({});

  const items = TIER_CODES.flatMap((tier) => {
    const qty = quantities[tier] ?? 0;
    return qty > 0 ? [{ tier, qty }] : [];
  });

  const totalQty = items.reduce((sum, item) => sum + item.qty, 0);

  function setQty(tier: TierCode, qty: number): void {
    setQuantities((current) => ({ ...current, [tier]: Math.max(0, qty) }));
  }

  return { quantities, items, totalQty, setQty };
}
