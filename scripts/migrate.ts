import { resolve } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { loadDatabaseEnv } from '#config/env';
import { createDatabase } from '#db/client';
import { createPool } from '#db/pool';

const MIGRATIONS_DIR = resolve(process.cwd(), 'migrations');

async function main(): Promise<void> {
  const pool = createPool(loadDatabaseEnv().DATABASE_URL);
  try {
    await migrate(createDatabase(pool), { migrationsFolder: MIGRATIONS_DIR });
    console.log('DB đã ở bản mới nhất.');
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
