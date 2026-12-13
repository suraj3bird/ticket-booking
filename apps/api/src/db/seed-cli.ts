import { loadConfig } from '../config.js';
import { createPool } from './pool.js';
import { seedDefaultEvent } from './seed.js';

const pool = createPool(loadConfig().DATABASE_URL);
try {
  const created = await seedDefaultEvent(pool);
  console.log(created ? 'Seeded the default event' : 'Default event already exists, nothing to do');
} finally {
  await pool.end();
}
