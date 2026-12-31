import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorCode } from '#errors/error-codes';
import { createTelegramDocumentSender } from '#lib/telegram';
import { ERROR_REPORT_API_PATHS } from '#modules/error-report/error-report.types';
import { createTestContext, daysFromNow, deviceA, TELEGRAM_ERROR_CHAT_ID } from './helpers';

const context = await createTestContext();

const report = {
  reportId: '7F3K9Q',
  at: '2026-12-24T15:57:39.822Z',
  app: { version: '0.1.2', electron: '45.6.1', os: 'win32 10.0.22631', uptimeSec: 412 },
  error: {
    source: 'ipc',
    action: 'stock:refresh',
    code: 2005,
    name: 'MARKETPLACE_UNAVAILABLE',
    stack: null,
  },
  shop: { marketplace: 'ozon', localId: 1, name: 'Mango Store', products: 1650 },
  repeats: 3,
  log: [
    '2026-12-24T15:57:39.822Z ERROR Marketplace failed /v1/analytics/stocks with 500',
    '2026-12-24T15:57:39.830Z ERROR IPC stock:refresh code=2005',
  ],
};

async function tokenFor(identity: string): Promise<string> {
  const { id } = await context.adminService.create({
    identity,
    expiresAt: daysFromNow(30),
    note: null,
  });
  return context.signToken({
    licenseId: String(id),
    deviceHash: deviceA,
    licenseExpiresAt: daysFromNow(30),
    maxShops: 1,
    usedShops: 0,
    shops: [],
  });
}

async function send(token: string, body: object = report) {
  const app = await context.buildTestApp();
  return app.inject({
    method: 'POST',
    url: ERROR_REPORT_API_PATHS.create,
    headers: { authorization: `Bearer ${token}` },
    payload: body,
  });
}

beforeEach(async () => {
  await context.reset();
  context.sendDocument.mockReset().mockResolvedValue(true);
});
afterAll(() => context.close());

describe('POST /v1/error-reports', () => {
  it('sends the summary and the whole report with the customer name', async () => {
    const response = await send(await tokenFor('khach a'));
    expect(response.statusCode).toBe(204);
    const sent = context.sendDocument.mock.calls[0]?.[0];
    expect(sent).toMatchObject({ chatId: TELEGRAM_ERROR_CHAT_ID, fileName: '7F3K9Q.json' });
    expect(sent?.caption).toBe(
      '⚠️ Mango 0.1.2 · khach a · Mango Store · #7F3K9Q\n' +
        'stock:refresh · Ozon · 2005 MARKETPLACE_UNAVAILABLE\n' +
        'Lặp 3 lần · 22:57 24/12\n' +
        'Marketplace failed /v1/analytics/stocks with 500',
    );
    expect(JSON.parse(sent?.content ?? '{}')).toMatchObject({ customer: 'khach a', ...report });
  });

  it('refuses a token it did not sign', async () => {
    const response = await send('not-a-token');
    expect(response.json()).toMatchObject({ error: { code: ErrorCode.LICENSE_INVALID } });
    expect(context.sendDocument).not.toHaveBeenCalled();
  });

  it('refuses a malformed report', async () => {
    const response = await send(await tokenFor('khach a'), { ...report, reportId: '../x' });
    expect(response.json()).toMatchObject({ error: { code: ErrorCode.REQUEST_INVALID } });
  });

  it('asks the app to keep the report when Telegram does not take it', async () => {
    context.sendDocument.mockResolvedValue(false);
    const response = await send(await tokenFor('khach a'));
    expect(response.statusCode).toBe(502);
    expect(response.json()).toMatchObject({
      error: { code: ErrorCode.ERROR_REPORT_NOT_DELIVERED },
    });
  });

  it('accepts a report bigger than the usual body limit', async () => {
    const log = Array.from({ length: 40 }, () => 'x'.repeat(1_000));
    const response = await send(await tokenFor('khach a'), { ...report, log });
    expect(response.statusCode).toBe(204);
  });
});

describe('createTelegramDocumentSender', () => {
  it('uploads the file into the topic', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));
    const sendDocument = createTelegramDocumentSender('test-token', request);
    const document = { chatId: '1', threadId: 9, caption: 'c', fileName: 'a.json', content: '{}' };
    await expect(sendDocument(document)).resolves.toBe(true);
    expect(request.mock.calls[0]?.[0]).toBe('https://api.telegram.org/bottest-token/sendDocument');
    const form = request.mock.calls[0]?.[1]?.body as FormData;
    expect(form.get('message_thread_id')).toBe('9');
  });
});
