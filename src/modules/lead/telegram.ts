export const TELEGRAM_API_URL = 'https://api.telegram.org';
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
