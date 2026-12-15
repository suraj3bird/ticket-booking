import type { BookingResponse } from '@ticket-booking/shared';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { formatRemaining } from '../../lib/countdown';
import { formatDateTime } from '../../lib/dates';
import { formatCents } from '../../lib/money';
import { TIER_LABELS } from '../../lib/tiers';
import { displayStatus, STATUS_LABELS } from './display-status';
import { useHoldCountdown } from './use-hold-countdown';

interface BookingListItemProps {
  booking: BookingResponse;
  offsetMs: number;
}

export function BookingListItem({ booking, offsetMs }: BookingListItemProps): ReactElement {
  const remainingMs = useHoldCountdown(booking.holdExpiresAt, offsetMs);
  const status = displayStatus(booking.status, remainingMs);
  const summary = booking.items.map((item) => `${item.qty} × ${TIER_LABELS[item.tier]}`).join(', ');

  return (
    <li className={`booking-item booking-item-${status.toLowerCase()}`}>
      <div className="booking-item-main">
        <p className="booking-item-summary">{summary}</p>
        <p className="muted small">
          {formatDateTime(booking.createdAt)} · {formatCents(booking.totalCents)}
        </p>
        {status === 'CONFIRMED' && (
          <p className="muted small">
            Reference <code>{booking.id}</code>
          </p>
        )}
      </div>
      <div className="booking-item-side">
        <span className={`status status-${status.toLowerCase()}`}>{STATUS_LABELS[status]}</span>
        {status === 'PENDING' && (
          <>
            <span className="small">{formatRemaining(remainingMs)} left to pay</span>
            <Link to={`/bookings/${booking.id}`} className="button button-primary">
              Continue to payment
            </Link>
          </>
        )}
        {(status === 'PROCESSING' || status === 'CONFIRMED') && (
          <Link to={`/bookings/${booking.id}`}>View</Link>
        )}
      </div>
    </li>
  );
}
