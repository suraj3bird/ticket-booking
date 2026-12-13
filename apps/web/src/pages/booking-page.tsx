import type { BookingResponse, PayBookingRequest } from '@ticket-booking/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { Link, useParams } from 'react-router';
import { payBooking, type ApiError } from '../api/client';
import { Alert } from '../components/alert';
import { Button } from '../components/button';
import { Spinner } from '../components/spinner';
import { Checkout } from '../features/booking/checkout';
import { Confirmation } from '../features/booking/confirmation';
import { HoldExpired } from '../features/booking/hold-expired';
import { bookingQueryKey, useBooking } from '../features/booking/use-booking';
import { useHoldCountdown } from '../features/booking/use-hold-countdown';
import { useUser } from '../features/user/user-context';
import { clockOffsetMs } from '../lib/countdown';

export function BookingPage(): ReactElement {
  const { bookingId = '' } = useParams();
  const { userId } = useUser();
  const query = useBooking(userId, bookingId);

  if (query.isPending) {
    return (
      <div className="centered">
        <Spinner label="Loading booking" />
      </div>
    );
  }

  if (!query.data) {
    const notFound = query.error?.code === 'NOT_FOUND' || query.error?.status === 400;
    return (
      <section className="panel">
        <Alert tone="error" title={notFound ? 'Booking not found' : "Couldn't load your booking"}>
          {notFound
            ? 'This booking does not exist or belongs to another user.'
            : query.error?.message}
        </Alert>
        {!notFound && (
          <Button
            variant="secondary"
            loading={query.isFetching}
            onClick={() => void query.refetch()}
          >
            Try again
          </Button>
        )}
        <Link to="/">Back to tickets</Link>
      </section>
    );
  }

  return (
    <BookingView
      booking={query.data}
      // When the response arrived, by this browser's clock.
      offsetMs={clockOffsetMs(query.data.serverTime, query.dataUpdatedAt)}
      userId={userId}
    />
  );
}

interface BookingViewProps {
  booking: BookingResponse;
  offsetMs: number;
  userId: string;
}

function BookingView({ booking, offsetMs, userId }: BookingViewProps): ReactElement {
  const queryClient = useQueryClient();
  const remainingMs = useHoldCountdown(booking.holdExpiresAt, offsetMs);
  const queryKey = bookingQueryKey(userId, booking.id);

  const pay = useMutation<BookingResponse, ApiError, PayBookingRequest['simulate']>({
    mutationFn: (simulate) => payBooking(userId, booking.id, { simulate }),
    onSuccess: (updated) => queryClient.setQueryData(queryKey, updated),
    // After a decline, a conflict or an expiry, show the server's view of the booking.
    onError: () => queryClient.invalidateQueries({ queryKey }),
  });

  if (booking.status === 'CONFIRMED') {
    return <Confirmation booking={booking} />;
  }

  // The sweeper may not have run yet, so a hold past its deadline counts as expired here too.
  const expired =
    booking.status === 'EXPIRED' ||
    pay.error?.code === 'HOLD_EXPIRED' ||
    (remainingMs === 0 && booking.status === 'PENDING' && !pay.isPending);
  if (expired) {
    return <HoldExpired />;
  }

  return (
    <Checkout
      booking={booking}
      remainingMs={remainingMs}
      paying={pay.isPending}
      payError={pay.error}
      onPay={(simulate) => pay.mutate(simulate)}
    />
  );
}
