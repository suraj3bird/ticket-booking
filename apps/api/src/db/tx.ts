import type { Pool, PoolClient } from 'pg';

// Runs fn inside BEGIN/COMMIT on one connection, rolling back on any error.
// Default READ COMMITTED is enough: correctness comes from row locks and
// conditional updates, not from the isolation level.
export async function withTransaction<T>(
  pool: Pool,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let destroyClient = false;
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {
      // Rollback failing means the connection is broken; don't return it to the pool.
      destroyClient = true;
    });
    throw err;
  } finally {
    client.release(destroyClient);
  }
}
