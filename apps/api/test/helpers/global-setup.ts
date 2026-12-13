import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { TestProject } from 'vitest/node';
import { runMigrations } from '../../src/db/migrate.js';
import { createPool } from '../../src/db/pool.js';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

// One real Postgres for the whole run. Locking behaviour can't be tested against a mock.
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const container: StartedPostgreSqlContainer = await new PostgreSqlContainer(
    'postgres:18-alpine',
  ).start();
  const databaseUrl = container.getConnectionUri();

  const pool = createPool(databaseUrl);
  await runMigrations(pool);
  await pool.end();

  project.provide('databaseUrl', databaseUrl);
  return async () => {
    await container.stop();
  };
}
