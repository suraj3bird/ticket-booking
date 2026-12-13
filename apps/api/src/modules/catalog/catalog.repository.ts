import type { TierAvailability } from '@ticket-booking/shared';
import type { Queryable } from '../../db/pool.js';

export interface EventRow {
  id: string;
  name: string;
  startsAt: Date;
}

export async function findEventById(db: Queryable, eventId: string): Promise<EventRow | undefined> {
  const { rows } = await db.query<EventRow>(
    'SELECT id, name, starts_at AS "startsAt" FROM events WHERE id = $1',
    [eventId],
  );
  return rows[0];
}

// "Available" uses the same rule as the reserve query: free tickets plus holds
// that have expired but haven't been swept yet.
export async function listTierAvailability(
  db: Queryable,
  eventId: string,
): Promise<TierAvailability[]> {
  const { rows } = await db.query<TierAvailability>(
    `SELECT t.code,
            t.price_cents AS "priceCents",
            count(k.id) FILTER (
              WHERE k.status = 'AVAILABLE' OR (k.status = 'HELD' AND k.held_until < now())
            )::int AS available
     FROM ticket_tiers t
     LEFT JOIN tickets k ON k.tier_id = t.id
     WHERE t.event_id = $1
     GROUP BY t.id
     ORDER BY t.id`,
    [eventId],
  );
  return rows;
}
