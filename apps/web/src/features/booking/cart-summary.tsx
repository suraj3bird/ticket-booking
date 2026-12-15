import {
  MAX_TICKETS_PER_ORDER,
  type CreateBookingRequest,
  type TierAvailability,
} from '@ticket-booking/shared';
import type { ReactElement, ReactNode } from 'react';
import { Button } from '../../components/button';
import { formatCents } from '../../lib/money';
import { TIER_LABELS } from '../../lib/tiers';

interface CartSummaryProps {
  items: CreateBookingRequest['items'];
  tiers: TierAvailability[];
  submitting: boolean;
  onReserve: () => void;
  /** Error or notice from the last reserve attempt. */
  notice?: ReactNode;
}

export function CartSummary({
  items,
  tiers,
  submitting,
  onReserve,
  notice,
}: CartSummaryProps): ReactElement {
  const lines = items.map((item) => {
    const priceCents = tiers.find((tier) => tier.code === item.tier)?.priceCents ?? 0;
    return { ...item, lineCents: priceCents * item.qty };
  });
  const totalCents = lines.reduce((sum, line) => sum + line.lineCents, 0);
  const totalQty = lines.reduce((sum, line) => sum + line.qty, 0);

  return (
    <aside className="cart" aria-labelledby="cart-title">
      <h2 id="cart-title">Your order</h2>
      {notice}
      {lines.length === 0 ? (
        <p className="muted">Pick tickets to get started.</p>
      ) : (
        <>
          <ul className="cart-lines">
            {lines.map((line) => (
              <li key={line.tier}>
                <span>
                  {line.qty} × {TIER_LABELS[line.tier]}
                </span>
                <span>{formatCents(line.lineCents)}</span>
              </li>
            ))}
          </ul>
          <p className="cart-total">
            <span>Total</span>
            <span>{formatCents(totalCents)}</span>
          </p>
        </>
      )}
      <Button disabled={lines.length === 0} loading={submitting} onClick={onReserve}>
        Reserve tickets
      </Button>
      <p className="muted small">
        {totalQty} of {MAX_TICKETS_PER_ORDER} tickets per order. Your tickets are held for a few
        minutes while you pay.
      </p>
    </aside>
  );
}
