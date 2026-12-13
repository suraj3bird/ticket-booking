import type { FastifyBaseLogger } from 'fastify';
import type { Pool } from 'pg';
import { expireOverdueBookings } from '../modules/booking/booking.repository.js';

const BATCH_SIZE = 500;

/**
 * Expires overdue bookings in batches until none are left. Reserve already treats
 * expired holds as free, so this only tidies up statuses and the availability count.
 */
export async function releaseExpiredHolds(pool: Pool, batchSize = BATCH_SIZE): Promise<number> {
  let total = 0;
  for (;;) {
    const expired = await expireOverdueBookings(pool, batchSize);
    total += expired;
    if (expired < batchSize) return total;
  }
}

export interface Sweeper {
  stop(): Promise<void>;
}

export function startSweeper(pool: Pool, intervalMs: number, log: FastifyBaseLogger): Sweeper {
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> | undefined;
  let stopped = false;

  async function run(): Promise<void> {
    try {
      const expired = await releaseExpiredHolds(pool);
      if (expired > 0) log.info({ expired }, 'expired overdue bookings');
    } catch (err) {
      // Next run tries again; reserve doesn't depend on the sweeper being up.
      log.error({ err }, 'sweeper run failed');
    }
  }

  // Schedule the next run only after this one ends, so runs never overlap.
  function schedule(): void {
    if (stopped) return;
    timer = setTimeout(() => {
      running = run().finally(schedule);
    }, intervalMs);
  }

  schedule();

  return {
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
    },
  };
}
