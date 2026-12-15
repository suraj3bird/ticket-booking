import type { BookingStatus } from '@ticket-booking/shared';

/**
 * The status to show. A PENDING booking whose countdown has reached zero is
 * already expired, even if the server's sweeper hasn't marked it yet.
 */
export function displayStatus(status: BookingStatus, remainingMs: number): BookingStatus {
  return status === 'PENDING' && remainingMs === 0 ? 'EXPIRED' : status;
}

export const STATUS_LABELS: Record<BookingStatus, string> = {
  PENDING: 'Awaiting payment',
  PROCESSING: 'Payment in progress',
  CONFIRMED: 'Confirmed',
  EXPIRED: 'Expired',
};
