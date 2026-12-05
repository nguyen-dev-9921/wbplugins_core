import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDatabase } from '#db/client';
import { createPool } from '#db/pool';
import { TEST_DATABASE_URL } from './helpers';

const MIGRATIONS_DIR = fileURLToPath(new URL('../migrations', import.meta.url));

export async function setup(): Promise<void> {
  const databaseName = new URL(TEST_DATABASE_URL).pathname.slice(1);
  if (!databaseName.endsWith('_test')) {
    throw new Error(`Từ chối xóa DB "${databaseName}": tên DB test phải kết thúc bằng _test.`);
  }

  const pool = createPool(TEST_DATABASE_URL);
  try {
    await pool.query('DROP SCHEMA IF EXISTS public, drizzle CASCADE');
    await pool.query('CREATE SCHEMA public');
    await migrate(createDatabase(pool), { migrationsFolder: MIGRATIONS_DIR });
  } finally {
    await pool.end();
  }
}
