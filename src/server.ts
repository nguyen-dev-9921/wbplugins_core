import pino, { type Logger } from 'pino';
import { buildApp } from './app';
import { setTimeout as delay } from 'node:timers/promises';
import { loadAlertEnv, loadLogEnv, loadServerEnv } from './config/env';
import { createDatabase } from './db/client';
import { createPool } from './db/pool';
import { buildLoggerOptions } from './logging/logger-options';
import { createFailureReporter } from './modules/alert/failure-reporter';
import { ServerAlertService } from './modules/alert/server-alert.service';
import { createAlertSender, createSupportSender } from './modules/alert/telegram-alerts';
import { AdminAuthService } from './modules/admin/admin-auth.service';
import { AdminPanelService } from './modules/admin/admin-panel.service';
import { adminRepository } from './modules/admin/admin.repository';
import { ErrorReportService } from './modules/error-report/error-report.service';
import { LeadService } from './modules/lead/lead.service';
import { LicenseAdminService } from './modules/license/license-admin.service';
import { createTelegramCaller, createTelegramDocumentSender } from '#lib/telegram';
import { licenseRepository } from './modules/license/license.repository';
import { LicenseService } from './modules/license/license.service';
import {
  createTokenReader,
  createTokenSigner,
  decodeBase64Pem,
} from './modules/license/license-token';
import { shopRepository } from './modules/shop/shop.repository';
import { ShopService } from './modules/shop/shop.service';

const FATAL_ALERT_TIMEOUT_MS = 5_000;

function createServerAlerts(logger: Logger) {
  const env = loadAlertEnv();
  const sendAlert = createAlertSender(env, createTelegramCaller(env.TELEGRAM_BOT_TOKEN));
  const send = async (text: string) => {
    const isSent = await sendAlert(text);
    if (!isSent) logger.warn('alert not delivered');
    return isSent;
  };
  return { send, service: new ServerAlertService({ send, now: () => new Date() }) };
}

type ServerAlerts = ReturnType<typeof createServerAlerts>;

async function main(logger: Logger, alerts: ServerAlerts): Promise<void> {
  const env = loadServerEnv();
  const now = () => new Date();
  const pool = createPool(env.DATABASE_URL);
  const privateKey = decodeBase64Pem(env.TOKEN_PRIVATE_KEY);
  const signToken = await createTokenSigner(privateKey, env.TOKEN_TTL_SECONDS, now);
  const db = createDatabase(pool);
  const callTelegram = createTelegramCaller(env.TELEGRAM_BOT_TOKEN);
  const licenses = new LicenseAdminService({
    db,
    repo: licenseRepository,
    shopRepo: shopRepository,
    now,
    notify: createSupportSender(env, callTelegram),
  });

  const reportFailure = createFailureReporter(
    (failure) => alerts.service.report(failure),
    (key) => licenseRepository.findByKey(db, key, { forUpdate: false }),
  );

  const licenseService = new LicenseService({
    db,
    repo: licenseRepository,
    shopRepo: shopRepository,
    signToken,
    now,
  });
  const app = await buildApp({
    licenseService,
    shopService: new ShopService({ licenses: licenseService, repo: shopRepository }),
    leadService: new LeadService({
      callTelegram,
      chatId: env.TELEGRAM_CHAT_ID,
      threadId: env.TELEGRAM_THREAD_ID,
      now,
    }),
    errorReportService: new ErrorReportService({
      db,
      repo: licenseRepository,
      readToken: createTokenReader(privateKey, now),
      sendDocument: createTelegramDocumentSender(env.TELEGRAM_BOT_TOKEN),
      chatId: env.TELEGRAM_ERROR_CHAT_ID,
      threadId: env.TELEGRAM_ERROR_THREAD_ID,
      now,
    }),
    admin: {
      auth: new AdminAuthService({ db, repo: adminRepository, now }),
      panel: new AdminPanelService({ licenses, now }),
    },
    webOrigin: env.WEB_ORIGIN,
    telegramWebhookSecret: env.TELEGRAM_WEBHOOK_SECRET,
    pingDatabase: async () => {
      await pool.query('SELECT 1');
    },
    rateLimitMax: env.RATE_LIMIT_MAX,
    trustProxy: env.TRUST_PROXY,
    logger,
    reportServerFailure: (failure) => void reportFailure(failure),
  });

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'shutting down');
    await app.close();
    await pool.end();
  };
  process.once('SIGINT', (signal) => void shutdown(signal));
  process.once('SIGTERM', (signal) => void shutdown(signal));

  await app.listen({ host: env.HOST, port: env.PORT });
  if (env.NODE_ENV === 'production') void alerts.send('🟢 Server đã khởi động');
}

async function reportFatal(error: unknown): Promise<never> {
  logger.fatal({ err: error }, 'fatal error');
  await Promise.race([
    alerts.service.report({ where: 'Server sập', error }),
    delay(FATAL_ALERT_TIMEOUT_MS),
  ]);
  process.exit(1);
}

const logger = pino(buildLoggerOptions(loadLogEnv()));
const alerts = createServerAlerts(logger);
process.on('uncaughtException', (error) => void reportFatal(error));
process.on('unhandledRejection', (reason) => void reportFatal(reason));
main(logger, alerts).catch(reportFatal);
