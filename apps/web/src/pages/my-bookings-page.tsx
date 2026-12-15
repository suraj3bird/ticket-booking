import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { Alert } from '../components/alert';
import { Button } from '../components/button';
import { Spinner } from '../components/spinner';
import { BookingListItem } from '../features/booking/booking-list-item';
import { useMyBookings } from '../features/booking/use-my-bookings';
import { useUser } from '../features/user/user-context';
import { clockOffsetMs } from '../lib/countdown';

export function MyBookingsPage(): ReactElement {
  const { userId } = useUser();
  const { data, error, isPending, isFetching, refetch, dataUpdatedAt } = useMyBookings(userId);

  if (isPending) {
    return (
      <div className="centered">
        <Spinner label="Loading your bookings" />
      </div>
    );
  }

  if (!data) {
    return (
      <Alert tone="error" title="Couldn't load your bookings">
        <p>{error?.message}</p>
        <Button variant="secondary" loading={isFetching} onClick={() => void refetch()}>
          Try again
        </Button>
      </Alert>
    );
  }

  const first = data.bookings[0];
  // Every booking in one response carries the same server time.
  const offsetMs = first ? clockOffsetMs(first.serverTime, dataUpdatedAt) : 0;

  return (
    <section aria-labelledby="my-bookings-title">
      <h2 id="my-bookings-title">My bookings</h2>
      {data.bookings.length === 0 ? (
        <div className="panel empty">
          <p className="muted">You haven't booked any tickets yet.</p>
          <Link to="/" className="button button-primary">
            Browse tickets
          </Link>
        </div>
      ) : (
        <ul className="booking-list">
          {data.bookings.map((booking) => (
            <BookingListItem key={booking.id} booking={booking} offsetMs={offsetMs} />
          ))}
        </ul>
      )}
    </section>
  );
}
