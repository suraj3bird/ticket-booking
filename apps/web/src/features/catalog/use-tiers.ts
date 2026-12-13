import type { EventTiersResponse } from '@ticket-booking/shared';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { getEventTiers, type ApiError } from '../../api/client';

const REFRESH_MS = 3000;

/** Tier prices and live availability, refreshed every few seconds while the page is open. */
export function useTiers(eventId: string): UseQueryResult<EventTiersResponse, ApiError> {
  return useQuery({
    queryKey: ['tiers', eventId],
    queryFn: () => getEventTiers(eventId),
    refetchInterval: REFRESH_MS,
  });
}
