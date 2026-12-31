const TELEGRAM_API_URL = 'https://api.telegram.org';
const CALL_TIMEOUT_MS = 10_000;

export type CallTelegram = (method: string, payload: object) => Promise<boolean>;

export function createTelegramCaller(
  token: string | undefined,
  request: typeof fetch = fetch,
): CallTelegram {
  return async (method, payload) => {
    if (!token) return false;
    try {
      const response = await request(`${TELEGRAM_API_URL}/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
      });
      return response.ok;
    } catch {
      return false;
    }
  };
}

export interface TelegramDocument {
  chatId: string;
  threadId?: number | undefined;
  caption: string;
  fileName: string;
  content: string;
}

export type SendTelegramDocument = (document: TelegramDocument) => Promise<boolean>;

export function createTelegramDocumentSender(
  token: string | undefined,
  request: typeof fetch = fetch,
): SendTelegramDocument {
  return async ({ chatId, threadId, caption, fileName, content }) => {
    if (!token) return false;
    const form = new FormData();
    form.set('chat_id', chatId);
    if (threadId !== undefined) form.set('message_thread_id', String(threadId));
    form.set('caption', caption);
    form.set('document', new Blob([content], { type: 'application/json' }), fileName);
    try {
      const response = await request(`${TELEGRAM_API_URL}/bot${token}/sendDocument`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
      });
      return response.ok;
    } catch {
      return false;
    }
  };
}
