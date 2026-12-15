import { DEFAULT_EVENT_ID, MAX_TICKETS_PER_ORDER, type TierCode } from '@ticket-booking/shared';
import { useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router';
import { Alert } from '../components/alert';
import { CartSummary } from '../features/booking/cart-summary';
import { QuantityStepper } from '../features/booking/quantity-stepper';
import { readSoldOut } from '../features/booking/sold-out';
import { useCart } from '../features/booking/use-cart';
import { useReserve } from '../features/booking/use-reserve';
import { TierList } from '../features/catalog/tier-list';
import { useTiers } from '../features/catalog/use-tiers';
import { useUser } from '../features/user/user-context';
import { TIER_LABELS } from '../lib/tiers';

export function HomePage(): ReactElement {
  const { userId } = useUser();
  const navigate = useNavigate();
  const { data } = useTiers(DEFAULT_EVENT_ID);
  const cart = useCart();
  const { mutation, resetKey } = useReserve(userId);
  const [soldOutNotice, setSoldOutNotice] = useState<string>();

  function changeQty(tier: TierCode, qty: number): void {
    cart.setQty(tier, qty);
    resetKey();
    setSoldOutNotice(undefined);
    mutation.reset();
  }

  function reserve(): void {
    mutation.mutate(cart.items, {
      onSuccess: (booking) => navigate(`/bookings/${booking.id}`),
      onError: (error) => {
        const soldOut = readSoldOut(error);
        if (!soldOut) return;
        // Cut the cart down to what's left so the user can reserve again in one click.
        changeQty(soldOut.tier, soldOut.available);
        const label = TIER_LABELS[soldOut.tier];
        setSoldOutNotice(
          soldOut.available === 0
            ? `${label} just sold out, so we removed it from your order.`
            : `Only ${soldOut.available} ${label} left. We've updated your order.`,
        );
      },
    });
  }

  let notice;
  if (soldOutNotice) {
    notice = <Alert tone="warning">{soldOutNotice}</Alert>;
  } else if (mutation.error) {
    notice = (
      <Alert tone="error" title="Couldn't reserve your tickets">
        {mutation.error.message}
      </Alert>
    );
  }

  return (
    <div className="home-layout">
      <TierList
        renderActions={(tier) => {
          const value = cart.quantities[tier.code] ?? 0;
          // Room left in the order, shared across tiers.
          const roomLeft = MAX_TICKETS_PER_ORDER - cart.totalQty;
          return (
            <QuantityStepper
              label={TIER_LABELS[tier.code]}
              value={value}
              max={Math.min(value + roomLeft, tier.available)}
              onChange={(qty) => changeQty(tier.code, qty)}
              // A cart change mid-request would drop the response and strand the hold.
              disabled={mutation.isPending}
            />
          );
        }}
      />
      <CartSummary
        items={cart.items}
        tiers={data?.tiers ?? []}
        submitting={mutation.isPending}
        onReserve={reserve}
        notice={notice}
      />
    </div>
  );
}
