const TELEGRAM_API_URL = 'https://api.telegram.org';
const SEND_TIMEOUT_MS = 10_000;

export type SendMessage = (text: string) => Promise<boolean>;

export interface TelegramTarget {
  token?: string | undefined;
  chatId?: string | undefined;
}

export function createTelegramSender(
  { token, chatId }: TelegramTarget,
  request: typeof fetch = fetch,
): SendMessage {
  return async (text) => {
    if (!token || !chatId) return false;
    try {
      const response = await request(`${TELEGRAM_API_URL}/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      return response.ok;
    } catch {
      return false;
    }
  };
}
