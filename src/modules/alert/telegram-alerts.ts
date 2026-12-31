import type { AlertEnv } from '#config/env';
import type { CallTelegram } from '#lib/telegram';

export function createSupportSender(env: AlertEnv, callTelegram: CallTelegram) {
  return async (text: string): Promise<boolean> => {
    if (!env.TELEGRAM_CHAT_ID) return false;
    const threadId = env.TELEGRAM_THREAD_ID;
    return callTelegram('sendMessage', {
      chat_id: env.TELEGRAM_CHAT_ID,
      ...(threadId === undefined ? {} : { message_thread_id: threadId }),
      text,
    });
  };
}

export function createAlertSender(env: AlertEnv, callTelegram: CallTelegram) {
  const hasErrorChat = Boolean(env.TELEGRAM_ERROR_CHAT_ID);
  const chatId = hasErrorChat ? env.TELEGRAM_ERROR_CHAT_ID : env.TELEGRAM_CHAT_ID;
  const threadId = hasErrorChat ? env.TELEGRAM_ERROR_THREAD_ID : env.TELEGRAM_THREAD_ID;

  return async (text: string): Promise<boolean> => {
    if (!chatId) return false;
    return callTelegram('sendMessage', {
      chat_id: chatId,
      ...(threadId === undefined ? {} : { message_thread_id: threadId }),
      text,
    });
  };
}
