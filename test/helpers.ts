import { createHash, generateKeyPairSync } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { vi, type Mock } from 'vitest';
import { buildApp } from '#app';
import { createDatabase } from '#db/client';
import { createPool } from '#db/pool';
import { LeadService } from '#modules/lead/lead.service';
import type { CallTelegram } from '#modules/lead/telegram';
import { LicenseAdminService } from '#modules/license/license-admin.service';
import { licenseRepository } from '#modules/license/license.repository';
import { LicenseService } from '#modules/license/license.service';
import { createTokenSigner } from '#modules/license/license-token';
import { shopRepository } from '#modules/shop/shop.repository';
import { ShopService } from '#modules/shop/shop.service';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgres://wbplugins:wbplugins_dev@localhost:5433/wbplugins_test';

export const WEB_ORIGIN = 'https://web.example';
export const TELEGRAM_CHAT_ID = '42';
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

export interface TestContext {
  pool: pg.Pool;
  publicKeyPem: string;
  licenseService: LicenseService;
  adminService: LicenseAdminService;
  shopService: ShopService;
  callTelegram: Mock<CallTelegram>;
  buildTestApp: (options?: { rateLimitMax?: number }) => Promise<FastifyInstance>;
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
  const adminService = new LicenseAdminService({ db, ...repos, now });
  const shopService = new ShopService({ licenses: licenseService, repo: shopRepository });
  const callTelegram = vi.fn<CallTelegram>();
  const leadService = new LeadService({
    callTelegram,
    chatId: TELEGRAM_CHAT_ID,
    now: () => TEST_NOW,
  });

  return {
    pool,
    publicKeyPem: publicKey,
    licenseService,
    adminService,
    shopService,
    callTelegram,
    buildTestApp: ({ rateLimitMax = 10_000 } = {}) =>
      buildApp({
        licenseService,
        shopService,
        leadService,
        webOrigin: WEB_ORIGIN,
        telegramWebhookSecret: TELEGRAM_WEBHOOK_SECRET,
        pingDatabase: async () => {
          await pool.query('SELECT 1');
        },
        rateLimitMax,
        trustProxy: false,
        logger: false,
      }),
    reset: async () => {
      await pool.query(
        'TRUNCATE licenses, activations, license_shops, audit_log RESTART IDENTITY CASCADE',
      );
    },
    close: () => pool.end(),
  };
}
