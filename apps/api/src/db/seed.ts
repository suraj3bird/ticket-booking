import { DEFAULT_EVENT_ID, type TierCode } from '@ticket-booking/shared';
import type { Pool } from 'pg';
import { withTransaction } from './tx.js';

interface TierSeed {
  code: TierCode;
  priceCents: number;
  totalQty: number;
}

const TIERS: TierSeed[] = [
  { code: 'VIP', priceCents: 100_00, totalQty: 100 },
  { code: 'FRONT_ROW', priceCents: 50_00, totalQty: 200 },
  { code: 'GA', priceCents: 10_00, totalQty: 5_000 },
];

/** Creates the default concert with its tiers and tickets. Returns false if it already exists. */
export async function seedDefaultEvent(pool: Pool): Promise<boolean> {
  return withTransaction(pool, async (client) => {
    const event = await client.query(
      `INSERT INTO events (id, name, starts_at)
       VALUES ($1, 'Summer Concert', '2027-06-19T19:00:00Z')
       ON CONFLICT (id) DO NOTHING`,
      [DEFAULT_EVENT_ID],
    );
    if (event.rowCount === 0) return false;

    for (const tier of TIERS) {
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO ticket_tiers (event_id, code, price_cents, total_qty)
         VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [DEFAULT_EVENT_ID, tier.code, tier.priceCents, tier.totalQty],
      );
      await client.query(
        'INSERT INTO tickets (tier_id) SELECT $1 FROM generate_series(1, $2::int)',
        [rows[0]?.id, tier.totalQty],
      );
    }
    return true;
  });
}
