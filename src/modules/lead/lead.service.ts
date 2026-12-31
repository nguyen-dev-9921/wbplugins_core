import { ErrorCode } from '#errors/error-codes';
import { AppError } from '#errors/app-error';
import { formatVietnamTime } from '#lib/dates';
import type { CallTelegram } from '#lib/telegram';
import type { LeadRequest, TelegramCallback } from './lead.types';

const HANDLED_ACTION = 'lead:handled';
const HANDLED_BUTTON = '✅ Đã xử lý';
const RETRY_NOTICE = 'Chưa đánh dấu được, bấm lại giúp nhé';

export interface LeadServiceDeps {
  callTelegram: CallTelegram;
  chatId?: string | undefined;
  threadId?: number | undefined;
  now: () => Date;
}

export class LeadService {
  readonly #deps: LeadServiceDeps;

  constructor(deps: LeadServiceDeps) {
    this.#deps = deps;
  }

  async create(lead: LeadRequest): Promise<void> {
    if (lead.website) return;
    const { callTelegram, chatId, threadId } = this.#deps;
    const isSent =
      chatId !== undefined &&
      (await callTelegram('sendMessage', {
        chat_id: chatId,
        ...(threadId === undefined ? {} : { message_thread_id: threadId }),
        text: describeLead(lead),
        reply_markup: {
          inline_keyboard: [[{ text: HANDLED_BUTTON, callback_data: HANDLED_ACTION }]],
        },
      }));
    if (!isSent) throw new AppError(ErrorCode.LEAD_NOT_DELIVERED);
  }

  async markHandled({ id, data, from, message }: TelegramCallback): Promise<void> {
    const { callTelegram, chatId, now } = this.#deps;
    if (data !== HANDLED_ACTION || !message?.text || String(message.chat.id) !== chatId) return;
    const name = [from.first_name, from.last_name].filter(Boolean).join(' ');
    const isMarked = await callTelegram('editMessageText', {
      chat_id: chatId,
      message_id: message.message_id,
      text: `${message.text}\n✅ Đã xử lý bởi ${name}, ${formatVietnamTime(now())}`,
    });
    await callTelegram('answerCallbackQuery', {
      callback_query_id: id,
      ...(isMarked ? {} : { text: RETRY_NOTICE }),
    });
  }
}

function describeLead({ phone, email, message, shops }: LeadRequest): string {
  return [
    'Khách cần tư vấn',
    `SĐT: ${phone}`,
    ...(email ? [`Email: ${email}`] : []),
    `Số cửa hàng: ${String(shops)}`,
    ...(message ? [`Lời nhắn: ${message}`] : []),
  ].join('\n');
}
