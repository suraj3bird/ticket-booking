import type { BookingResponse } from '@ticket-booking/shared';
import type { ReactElement } from 'react';
import { formatCents } from '../../lib/money';
import { TIER_LABELS } from '../../lib/tiers';

export function OrderSummary({ booking }: { booking: BookingResponse }): ReactElement {
  return (
    <div className="order-summary">
      <ul className="cart-lines">
        {booking.items.map((item) => (
          <li key={item.tier}>
            <span>
              {item.qty} × {TIER_LABELS[item.tier]}
            </span>
            <span>{formatCents(item.qty * item.unitPriceCents)}</span>
          </li>
        ))}
      </ul>
      <p className="cart-total">
        <span>Total</span>
        <span>{formatCents(booking.totalCents)}</span>
      </p>
    </div>
  );
}
