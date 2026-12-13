import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { inject } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createPool } from '../../src/db/pool.js';
import { seedDefaultEvent } from '../../src/db/seed.js';
import { createTestGateway, type TestGateway } from './test-gateway.js';

export interface TestEnv {
  app: FastifyInstance;
  pool: Pool;
  gateway: TestGateway;
}

export function createTestEnv(): TestEnv {
  const databaseUrl = inject('databaseUrl');
  const gateway = createTestGateway();
  const app = buildApp(
    {
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: 0,
      LOG_LEVEL: 'silent',
      DATABASE_URL: databaseUrl,
      HOLD_TTL_SECONDS: 300,
      PAYMENT_DELAY_MS: 0,
      SWEEPER_INTERVAL_SECONDS: 0,
    },
    { paymentGateway: gateway },
  );
  return { app, pool: createPool(databaseUrl), gateway };
}

/** Empties every table and seeds the default event again. */
export async function resetDatabase(pool: Pool): Promise<void> {
  await pool.query(
    'TRUNCATE events, ticket_tiers, bookings, booking_items, tickets RESTART IDENTITY CASCADE',
  );
  await seedDefaultEvent(pool);
}

export async function closeTestEnv({ app, pool }: TestEnv): Promise<void> {
  await app.close();
  await pool.end();
}
