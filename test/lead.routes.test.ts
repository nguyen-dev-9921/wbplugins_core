import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorCode } from '#errors/error-codes';
import { LEAD_API_PATHS } from '#modules/lead/lead.types';
import { createTelegramSender } from '#modules/lead/telegram';
import { createTestContext, WEB_ORIGIN } from './helpers';

const context = await createTestContext();
const lead = { phone: '0901 234 567', shops: 4 };

async function send(body: object) {
  const app = await context.buildTestApp();
  return app.inject({ method: 'POST', url: LEAD_API_PATHS.create, payload: body });
}

beforeEach(() => {
  context.sendMessage.mockReset().mockResolvedValue(true);
});
afterAll(() => context.close());

describe('POST /v1/leads', () => {
  it('forwards the contact and allows the web origin', async () => {
    const response = await send({ ...lead, email: 'khach@example.com', message: ' gọi tối ' });
    expect(response.statusCode).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe(WEB_ORIGIN);
    expect(context.sendMessage).toHaveBeenCalledWith(
      'Khách cần tư vấn\nSĐT: 0901 234 567\nEmail: khach@example.com\n' +
        'Số cửa hàng: 4\nLời nhắn: gọi tối',
    );
  });

  it.each([
    { ...lead, phone: 'abc' },
    { ...lead, phone: '123' },
    { ...lead, email: 'sai' },
    { ...lead, shops: 0 },
  ])('rejects %j', async (body) => {
    const response = await send(body);
    expect(response.json()).toMatchObject({ error: { code: ErrorCode.REQUEST_INVALID } });
    expect(context.sendMessage).not.toHaveBeenCalled();
  });

  it('drops a bot that fills the hidden field', async () => {
    const response = await send({ ...lead, website: 'http://spam.example' });
    expect(response.statusCode).toBe(204);
    expect(context.sendMessage).not.toHaveBeenCalled();
  });

  it('reports when Telegram does not take the message', async () => {
    context.sendMessage.mockResolvedValue(false);
    const response = await send(lead);
    expect(response.statusCode).toBe(502);
    expect(response.json()).toMatchObject({ error: { code: ErrorCode.LEAD_NOT_DELIVERED } });
  });

  it('limits how often one address can send', async () => {
    const app = await context.buildTestApp();
    const request = { method: 'POST', url: LEAD_API_PATHS.create, payload: lead } as const;
    for (let sent = 0; sent < 5; sent += 1) await app.inject(request);
    const response = await app.inject(request);
    expect(response.statusCode).toBe(429);
    expect(response.headers['access-control-allow-origin']).toBe(WEB_ORIGIN);
  });

  it('answers the preflight request', async () => {
    const app = await context.buildTestApp();
    const response = await app.inject({ method: 'OPTIONS', url: LEAD_API_PATHS.create });
    expect(response.statusCode).toBe(204);
    expect(response.headers['access-control-allow-methods']).toBe('POST');
  });
});

describe('createTelegramSender', () => {
  const target = { token: 'test-token', chatId: '42' };

  it('posts the text to the chat', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));
    await expect(createTelegramSender(target, request)('xin chào')).resolves.toBe(true);
    expect(request.mock.calls[0]?.[1]?.body).toBe('{"chat_id":"42","text":"xin chào"}');
  });

  it('fails without a token or when the request fails', async () => {
    const request = vi.fn<typeof fetch>().mockRejectedValue(new Error('offline'));
    await expect(createTelegramSender({}, request)('a')).resolves.toBe(false);
    expect(request).not.toHaveBeenCalled();
    await expect(createTelegramSender(target, request)('a')).resolves.toBe(false);
  });
});
