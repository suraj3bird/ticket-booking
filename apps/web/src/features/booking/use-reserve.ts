import {
  DEFAULT_EVENT_ID,
  type BookingResponse,
  type CreateBookingRequest,
} from '@ticket-booking/shared';
import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import { useRef } from 'react';
import { createBooking, type ApiError } from '../../api/client';

export interface Reserve {
  mutation: UseMutationResult<BookingResponse, ApiError, CreateBookingRequest['items']>;
  /** Call whenever the cart changes, so the next attempt gets a new key. */
  resetKey: () => void;
}

/**
 * One idempotency key per checkout attempt. A retry after a timeout or a lost response
 * reuses it, so the server returns the booking it already made instead of holding
 * tickets twice. Changing the cart starts a new attempt with a new key.
 */
export function useReserve(userId: string): Reserve {
  const queryClient = useQueryClient();
  const keyRef = useRef<string | undefined>(undefined);

  const mutation = useMutation<BookingResponse, ApiError, CreateBookingRequest['items']>({
    mutationFn: (items) => {
      keyRef.current ??= crypto.randomUUID();
      return createBooking(userId, keyRef.current, { eventId: DEFAULT_EVENT_ID, items });
    },
    // Held tickets change the counts either way, so refresh them now.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['tiers'] }),
  });

  return {
    mutation,
    resetKey: () => {
      keyRef.current = undefined;
    },
  };
}
