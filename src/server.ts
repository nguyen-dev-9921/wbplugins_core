import type { FastifyServerOptions } from 'fastify';
import { buildApp } from './app';
import { loadServerEnv, type ServerEnv } from './config/env';
import { createDatabase } from './db/client';
import { createPool } from './db/pool';
import { licenseRepository } from './modules/license/license.repository';
import { LicenseService } from './modules/license/license.service';
import { createTokenSigner, decodeBase64Pem } from './modules/license/license-token';

const LOG_REDACT_PATHS = ['req.headers.authorization', '*.key', '*.token', '*.deviceHash'];

function loggerOptions(env: ServerEnv): FastifyServerOptions['logger'] {
  return {
    level: env.LOG_LEVEL,
    redact: LOG_REDACT_PATHS,
    ...(env.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty' } } : {}),
  };
}

async function main(): Promise<void> {
  const env = loadServerEnv();
  const now = () => new Date();
  const pool = createPool(env.DATABASE_URL);
  const signToken = await createTokenSigner(
    decodeBase64Pem(env.TOKEN_PRIVATE_KEY),
    env.TOKEN_TTL_SECONDS,
    now,
  );

  const app = await buildApp({
    licenseService: new LicenseService({
      db: createDatabase(pool),
      repo: licenseRepository,
      signToken,
      now,
    }),
    pingDatabase: async () => {
      await pool.query('SELECT 1');
    },
    rateLimitMax: env.RATE_LIMIT_MAX,
    trustProxy: env.TRUST_PROXY,
    logger: loggerOptions(env),
  });

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'shutting down');
    await app.close();
    await pool.end();
  };
  process.once('SIGINT', (signal) => void shutdown(signal));
  process.once('SIGTERM', (signal) => void shutdown(signal));

  await app.listen({ host: env.HOST, port: env.PORT });
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
