import pino, { type Logger } from 'pino';
import { buildApp } from './app';
import { loadLogEnv, loadServerEnv } from './config/env';
import { createDatabase } from './db/client';
import { createPool } from './db/pool';
import { buildLoggerOptions } from './logging/logger-options';
import { LeadService } from './modules/lead/lead.service';
import { createTelegramCaller } from './modules/lead/telegram';
import { licenseRepository } from './modules/license/license.repository';
import { LicenseService } from './modules/license/license.service';
import { createTokenSigner, decodeBase64Pem } from './modules/license/license-token';
import { shopRepository } from './modules/shop/shop.repository';
import { ShopService } from './modules/shop/shop.service';

async function main(logger: Logger): Promise<void> {
  const env = loadServerEnv();
  const now = () => new Date();
  const pool = createPool(env.DATABASE_URL);
  const signToken = await createTokenSigner(
    decodeBase64Pem(env.TOKEN_PRIVATE_KEY),
    env.TOKEN_TTL_SECONDS,
    now,
  );

  const licenseService = new LicenseService({
    db: createDatabase(pool),
    repo: licenseRepository,
    shopRepo: shopRepository,
    signToken,
    now,
  });
  const app = await buildApp({
    licenseService,
    shopService: new ShopService({ licenses: licenseService, repo: shopRepository }),
    leadService: new LeadService({
      callTelegram: createTelegramCaller(env.TELEGRAM_BOT_TOKEN),
      chatId: env.TELEGRAM_CHAT_ID,
      now,
    }),
    webOrigin: env.WEB_ORIGIN,
    telegramWebhookSecret: env.TELEGRAM_WEBHOOK_SECRET,
    pingDatabase: async () => {
      await pool.query('SELECT 1');
    },
    rateLimitMax: env.RATE_LIMIT_MAX,
    trustProxy: env.TRUST_PROXY,
    logger,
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

function reportFatal(logger: Logger, error: unknown): never {
  logger.fatal({ err: error }, 'fatal error');
  process.exit(1);
}

const logger = pino(buildLoggerOptions(loadLogEnv()));
process.on('uncaughtException', (error) => reportFatal(logger, error));
process.on('unhandledRejection', (reason) => reportFatal(logger, reason));
main(logger).catch((error: unknown) => reportFatal(logger, error));
