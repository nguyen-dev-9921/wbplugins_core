import { createHash, generateKeyPairSync } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { vi, type Mock } from 'vitest';
import { buildApp, type AppDeps } from '#app';
import { createDatabase } from '#db/client';
import { createPool } from '#db/pool';
import { AdminAuthService } from '#modules/admin/admin-auth.service';
import { AdminPanelService } from '#modules/admin/admin-panel.service';
import { adminRepository } from '#modules/admin/admin.repository';
import { ErrorReportService } from '#modules/error-report/error-report.service';
import { LeadService } from '#modules/lead/lead.service';
import type { CallTelegram, SendTelegramDocument } from '#lib/telegram';
import { LicenseAdminService } from '#modules/license/license-admin.service';
import { licenseRepository } from '#modules/license/license.repository';
import { LicenseService } from '#modules/license/license.service';
import {
  createTokenReader,
  createTokenSigner,
  type SignLicenseToken,
} from '#modules/license/license-token';
import { shopRepository } from '#modules/shop/shop.repository';
import { ShopService } from '#modules/shop/shop.service';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgres://wbplugins:wbplugins_dev@localhost:5433/wbplugins_test';

export const WEB_ORIGIN = 'https://web.example';
export const TELEGRAM_CHAT_ID = '42';
export const TELEGRAM_ERROR_CHAT_ID = '43';
export const TELEGRAM_WEBHOOK_SECRET = 'test-webhook-secret';
export const TEST_NOW = new Date('2026-12-24T08:20:00Z');
const TOKEN_TTL_SECONDS = 600;
const DAY_MS = 24 * 60 * 60 * 1000;

export const deviceA = fakeDeviceHash('device-a');
export const deviceB = fakeDeviceHash('device-b');
export const deviceC = fakeDeviceHash('device-c');

export function fakeDeviceHash(seed: string): string {
  return createHash('sha256').update(seed).digest('hex');
}

export function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * DAY_MS);
}

export interface TestAppOptions {
  rateLimitMax?: number;
  logger?: AppDeps['logger'];
  reportServerFailure?: AppDeps['reportServerFailure'];
}

export interface TestContext {
  pool: pg.Pool;
  publicKeyPem: string;
  licenseService: LicenseService;
  adminService: LicenseAdminService;
  shopService: ShopService;
  callTelegram: Mock<CallTelegram>;
  sendDocument: Mock<SendTelegramDocument>;
  adminAuth: AdminAuthService;
  signToken: SignLicenseToken;
  buildTestApp: (options?: TestAppOptions) => Promise<FastifyInstance>;
  reset: () => Promise<void>;
  close: () => Promise<void>;
}

export async function createTestContext(): Promise<TestContext> {
  const now = () => new Date();
  const pool = createPool(TEST_DATABASE_URL);
  const db = createDatabase(pool);
  const { privateKey, publicKey } = generateKeyPairSync('ed25519', {
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  const signToken = await createTokenSigner(privateKey, TOKEN_TTL_SECONDS, now);
  const repos = { repo: licenseRepository, shopRepo: shopRepository };
  const licenseService = new LicenseService({ db, ...repos, signToken, now });
  const shopService = new ShopService({ licenses: licenseService, repo: shopRepository });
  const callTelegram = vi.fn<CallTelegram>();
  const adminService = new LicenseAdminService({
    db,
    ...repos,
    now,
    notify: (text) => callTelegram('sendMessage', { chat_id: TELEGRAM_CHAT_ID, text }),
  });
  const leadService = new LeadService({
    callTelegram,
    chatId: TELEGRAM_CHAT_ID,
    now: () => TEST_NOW,
  });

  const sendDocument = vi.fn<SendTelegramDocument>();
  const errorReportService = new ErrorReportService({
    db,
    repo: licenseRepository,
    readToken: createTokenReader(privateKey, now),
    sendDocument,
    chatId: TELEGRAM_ERROR_CHAT_ID,
    now: () => TEST_NOW,
  });
  const adminAuth = new AdminAuthService({ db, repo: adminRepository, now });
  const panel = new AdminPanelService({
    licenses: adminService,
    now,
  });

  return {
    sendDocument,
    adminAuth,
    signToken,
    pool,
    publicKeyPem: publicKey,
    licenseService,
    adminService,
    shopService,
    callTelegram,
    buildTestApp: ({
      rateLimitMax = 10_000,
      logger = false,
      reportServerFailure = () => undefined,
    } = {}) =>
      buildApp({
        licenseService,
        shopService,
        leadService,
        errorReportService,
        admin: { auth: adminAuth, panel },
        webOrigin: WEB_ORIGIN,
        telegramWebhookSecret: TELEGRAM_WEBHOOK_SECRET,
        pingDatabase: async () => {
          await pool.query('SELECT 1');
        },
        rateLimitMax,
        trustProxy: false,
        logger,
        reportServerFailure,
      }),
    reset: async () => {
      await pool.query(
        'TRUNCATE licenses, activations, license_shops, audit_log, admins, admin_sessions, admin_login_attempts RESTART IDENTITY CASCADE',
      );
    },
    close: () => pool.end(),
  };
}
