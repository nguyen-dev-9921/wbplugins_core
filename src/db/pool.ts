import pg from 'pg';

const POOL_MAX_CONNECTIONS = 10;

export function createPool(databaseUrl: string): pg.Pool {
  return new pg.Pool({ connectionString: databaseUrl, max: POOL_MAX_CONNECTIONS });
}
