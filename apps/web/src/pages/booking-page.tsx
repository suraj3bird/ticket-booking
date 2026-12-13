import type { ReactElement } from 'react';
import { useParams } from 'react-router';

export function BookingPage(): ReactElement {
  const { bookingId } = useParams();
  return <p>Booking {bookingId} is reserved. Checkout comes next.</p>;
}
