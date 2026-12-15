import type { BookingListResponse } from '@ticket-booking/shared';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { listBookings, type ApiError } from '../../api/client';

export function useMyBookings(userId: string): UseQueryResult<BookingListResponse, ApiError> {
  return useQuery({
    queryKey: ['bookings', userId],
    queryFn: () => listBookings(userId),
  });
}
