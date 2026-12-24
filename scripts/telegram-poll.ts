import { z } from 'zod';
import { loadServerEnv } from '#config/env';
import { telegramUpdateSchema } from '#modules/lead/lead.schemas';
import { LeadService } from '#modules/lead/lead.service';
import { createTelegramCaller, TELEGRAM_API_URL } from '#modules/lead/telegram';

const POLL_SECONDS = 30;
const REQUEST_TIMEOUT_MS = (POLL_SECONDS + 10) * 1000;

const pollSchema = z.object({
  ok: z.boolean(),
  description: z.string().optional(),
  result: z.array(telegramUpdateSchema.extend({ update_id: z.number().int() })).default([]),
});

const env = loadServerEnv();
const service = new LeadService({
  callTelegram: createTelegramCaller(env.TELEGRAM_BOT_TOKEN),
  chatId: env.TELEGRAM_CHAT_ID,
  now: () => new Date(),
});

let offset = 0;
process.stdout.write('Đang chờ bấm nút trên Telegram, Ctrl+C để dừng\n');
for (;;) {
  const url = `${TELEGRAM_API_URL}/bot${env.TELEGRAM_BOT_TOKEN ?? ''}/getUpdates`;
  const response = await fetch(`${url}?timeout=${String(POLL_SECONDS)}&offset=${String(offset)}`, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const updates = pollSchema.parse(await response.json());
  if (!updates.ok) throw new Error(updates.description ?? 'getUpdates thất bại');
  for (const update of updates.result) {
    offset = update.update_id + 1;
    if (!update.callback_query) continue;
    await service.markHandled(update.callback_query);
    process.stdout.write('Đã xử lý một lượt bấm\n');
  }
}
