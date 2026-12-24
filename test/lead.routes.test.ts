import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorCode } from '#errors/error-codes';
import { LEAD_API_PATHS } from '#modules/lead/lead.types';
import { createTelegramCaller } from '#modules/lead/telegram';
import {
  createTestContext,
  TELEGRAM_CHAT_ID,
  TELEGRAM_WEBHOOK_SECRET,
  WEB_ORIGIN,
} from './helpers';

const context = await createTestContext();
const lead = { phone: '0901 234 567', shops: 4 };

async function send(body: object) {
  const app = await context.buildTestApp();
  return app.inject({ method: 'POST', url: LEAD_API_PATHS.create, payload: body });
}

beforeEach(() => {
  context.callTelegram.mockReset().mockResolvedValue(true);
});
afterAll(() => context.close());

describe('POST /v1/leads', () => {
  it('forwards the contact and allows the web origin', async () => {
    const response = await send({ ...lead, email: 'khach@example.com', message: ' gọi tối ' });
    expect(response.statusCode).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe(WEB_ORIGIN);
    expect(context.callTelegram).toHaveBeenCalledWith('sendMessage', {
      chat_id: TELEGRAM_CHAT_ID,
      text:
        'Khách cần tư vấn\nSĐT: 0901 234 567\nEmail: khach@example.com\n' +
        'Số cửa hàng: 4\nLời nhắn: gọi tối',
      reply_markup: {
        inline_keyboard: [[{ text: '✅ Đã xử lý', callback_data: 'lead:handled' }]],
      },
    });
  });

  it.each([
    { ...lead, phone: 'abc' },
    { ...lead, phone: '123' },
    { ...lead, email: 'sai' },
    { ...lead, shops: 0 },
  ])('rejects %j', async (body) => {
    const response = await send(body);
    expect(response.json()).toMatchObject({ error: { code: ErrorCode.REQUEST_INVALID } });
    expect(context.callTelegram).not.toHaveBeenCalled();
  });

  it('drops a bot that fills the hidden field', async () => {
    const response = await send({ ...lead, website: 'http://spam.example' });
    expect(response.statusCode).toBe(204);
    expect(context.callTelegram).not.toHaveBeenCalled();
  });

  it('reports when Telegram does not take the message', async () => {
    context.callTelegram.mockResolvedValue(false);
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

describe('POST /v1/telegram/webhook', () => {
  const callback = {
    id: 'press-1',
    data: 'lead:handled',
    from: { first_name: 'Văn', last_name: 'Nguyên' },
    message: { message_id: 7, chat: { id: Number(TELEGRAM_CHAT_ID) }, text: 'Khách cần tư vấn' },
  };

  async function press(body: object, secret = TELEGRAM_WEBHOOK_SECRET) {
    const app = await context.buildTestApp();
    return app.inject({
      method: 'POST',
      url: LEAD_API_PATHS.telegramWebhook,
      headers: { 'x-telegram-bot-api-secret-token': secret },
      payload: body,
    });
  }

  it('marks the message with who handled it and when', async () => {
    const response = await press({ update_id: 1, callback_query: callback });
    expect(response.statusCode).toBe(204);
    expect(context.callTelegram.mock.calls).toEqual([
      [
        'editMessageText',
        {
          chat_id: TELEGRAM_CHAT_ID,
          message_id: 7,
          text: 'Khách cần tư vấn\n✅ Đã xử lý bởi Văn Nguyên, 15:20 24/12',
        },
      ],
      ['answerCallbackQuery', { callback_query_id: 'press-1' }],
    ]);
  });

  it('asks to press again when the message cannot be edited', async () => {
    context.callTelegram.mockResolvedValueOnce(false);
    await press({ callback_query: callback });
    expect(context.callTelegram).toHaveBeenLastCalledWith('answerCallbackQuery', {
      callback_query_id: 'press-1',
      text: 'Chưa đánh dấu được, bấm lại giúp nhé',
    });
  });

  it('rejects a wrong secret', async () => {
    const response = await press({ callback_query: callback }, 'guess');
    expect(response.statusCode).toBe(404);
    expect(context.callTelegram).not.toHaveBeenCalled();
  });

  it.each([
    { ...callback, data: 'other' },
    { ...callback, message: { ...callback.message, chat: { id: 1 } } },
  ])('ignores %j', async (other) => {
    const response = await press({ callback_query: other });
    expect(response.statusCode).toBe(204);
    expect(context.callTelegram).not.toHaveBeenCalled();
  });
});

describe('createTelegramCaller', () => {
  it('posts the payload to the method', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));
    const call = createTelegramCaller('test-token', request);
    await expect(call('sendMessage', { text: 'xin chào' })).resolves.toBe(true);
    expect(request.mock.calls[0]?.[0]).toBe('https://api.telegram.org/bottest-token/sendMessage');
    expect(request.mock.calls[0]?.[1]?.body).toBe('{"text":"xin chào"}');
  });

  it('fails without a token or when the request fails', async () => {
    const request = vi.fn<typeof fetch>().mockRejectedValue(new Error('offline'));
    await expect(createTelegramCaller(undefined, request)('a', {})).resolves.toBe(false);
    expect(request).not.toHaveBeenCalled();
    await expect(createTelegramCaller('t', request)('a', {})).resolves.toBe(false);
  });
});
