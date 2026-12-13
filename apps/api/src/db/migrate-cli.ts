import { loadConfig } from '../config.js';
import { runMigrations } from './migrate.js';
import { createPool } from './pool.js';

const pool = createPool(loadConfig().DATABASE_URL);
try {
  const applied = await runMigrations(pool);
  console.log(applied.length > 0 ? `Applied: ${applied.join(', ')}` : 'Already up to date');
} finally {
  await pool.end();
}
