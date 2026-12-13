import type { TierAvailability } from '@ticket-booking/shared';
import type { ReactElement, ReactNode } from 'react';
import { formatCents } from '../../lib/money';
import { LOW_STOCK_THRESHOLD, TIER_LABELS } from '../../lib/tiers';

interface TierCardProps {
  tier: TierAvailability;
  /** Controls for adding the tier to the cart. */
  children?: ReactNode;
}

function stockLabel(available: number): { text: string; className: string } {
  if (available === 0) return { text: 'Sold out', className: 'stock stock-out' };
  if (available <= LOW_STOCK_THRESHOLD) {
    return { text: `Only ${available} left`, className: 'stock stock-low' };
  }
  return { text: `${available.toLocaleString('en-US')} available`, className: 'stock' };
}

export function TierCard({ tier, children }: TierCardProps): ReactElement {
  const stock = stockLabel(tier.available);
  return (
    <li className={tier.available === 0 ? 'tier-card tier-card-sold-out' : 'tier-card'}>
      <div>
        <h3 className="tier-name">{TIER_LABELS[tier.code]}</h3>
        <p className="tier-price">{formatCents(tier.priceCents)}</p>
        <p className={stock.className}>{stock.text}</p>
      </div>
      {children}
    </li>
  );
}
