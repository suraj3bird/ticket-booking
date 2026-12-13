import { Pool, type PoolClient } from 'pg';

export function createPool(connectionString: string): Pool {
  return new Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 5_000,
    // If a transaction is left open by a bug or a stuck request, Postgres ends it
    // and releases its ticket locks instead of blocking other buyers.
    idle_in_transaction_session_timeout: 10_000,
  });
}

// Repositories accept either, so the same function works inside or outside a transaction.
export type Queryable = Pool | PoolClient;
