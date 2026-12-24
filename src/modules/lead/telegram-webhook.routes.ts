import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { ErrorCode } from '#errors/error-codes';
import { AppError } from '#errors/app-error';
import { parseBody } from '#http/parse-body';
import { telegramUpdateSchema } from './lead.schemas';
import type { LeadService } from './lead.service';
import { LEAD_API_PATHS } from './lead.types';

const SECRET_HEADER = 'x-telegram-bot-api-secret-token';
const HTTP_NO_CONTENT = 204;

export function registerTelegramWebhookRoutes(
  app: FastifyInstance,
  service: LeadService,
  secret: string | undefined,
): void {
  app.post(LEAD_API_PATHS.telegramWebhook, async (request, reply) => {
    if (!isSameSecret(request.headers[SECRET_HEADER], secret)) {
      throw new AppError(ErrorCode.ROUTE_NOT_FOUND);
    }
    const { callback_query: callback } = parseBody(telegramUpdateSchema, request.body);
    if (callback) await service.markHandled(callback);
    return reply.status(HTTP_NO_CONTENT).send();
  });
}

function isSameSecret(received: unknown, expected: string | undefined): boolean {
  if (typeof received !== 'string' || !expected) return false;
  const left = Buffer.from(received);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}
