import type { BookingResponse } from '@ticket-booking/shared';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { Alert } from '../../components/alert';
import { OrderSummary } from './order-summary';

export function Confirmation({ booking }: { booking: BookingResponse }): ReactElement {
  return (
    <section className="panel" aria-labelledby="confirmation-title">
      <h2 id="confirmation-title">You're going!</h2>
      <Alert tone="success">Payment received. Your tickets are confirmed.</Alert>
      <p className="muted small">
        Booking reference <code>{booking.id}</code>
      </p>
      <OrderSummary booking={booking} />
      <Link to="/" className="button button-secondary">
        Book more tickets
      </Link>
    </section>
  );
}
