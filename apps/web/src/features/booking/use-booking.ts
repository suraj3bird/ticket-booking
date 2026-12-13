import type { BookingResponse } from '@ticket-booking/shared';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { getBooking, type ApiError } from '../../api/client';

export function bookingQueryKey(userId: string, bookingId: string): string[] {
  return ['booking', userId, bookingId];
}

export function useBooking(
  userId: string,
  bookingId: string,
): UseQueryResult<BookingResponse, ApiError> {
  return useQuery({
    queryKey: bookingQueryKey(userId, bookingId),
    queryFn: () => getBooking(userId, bookingId),
    // A payment started elsewhere (another tab, a reload mid-payment) settles on its own.
    refetchInterval: (query) => (query.state.data?.status === 'PROCESSING' ? 1000 : false),
    // A missing booking won't appear by asking again.
    retry: (failureCount, error) => error.status >= 500 && failureCount < 2,
  });
}
