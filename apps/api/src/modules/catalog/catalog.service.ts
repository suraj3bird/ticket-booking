import type { EventTiersResponse } from '@ticket-booking/shared';
import type { Pool } from 'pg';
import { NotFoundError } from '../../errors.js';
import { findEventById, listTierAvailability } from './catalog.repository.js';

export interface CatalogService {
  getEventTiers(eventId: string): Promise<EventTiersResponse>;
}

export function createCatalogService(pool: Pool): CatalogService {
  return {
    async getEventTiers(eventId) {
      const event = await findEventById(pool, eventId);
      if (!event) {
        throw new NotFoundError('Event not found', { eventId });
      }
      const tiers = await listTierAvailability(pool, eventId);
      return {
        event: { id: event.id, name: event.name, startsAt: event.startsAt.toISOString() },
        tiers,
      };
    },
  };
}
