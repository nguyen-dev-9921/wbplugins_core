import type { FastifyInstance } from 'fastify';
import { AppError } from '#errors/app-error';
import { ErrorCode } from '#errors/error-codes';
import { parseBody } from '#http/parse-body';
import { errorReportBodySchema } from './error-report.schemas';
import type { ErrorReportService } from './error-report.service';
import { ERROR_REPORT_API_PATHS } from './error-report.types';

const REPORTS_PER_WINDOW = 5;
const RATE_LIMIT_WINDOW = '1 minute';
const BODY_LIMIT_BYTES = 512 * 1024;
const BEARER_PREFIX = 'Bearer ';
const HTTP_NO_CONTENT = 204;

export function registerErrorReportRoutes(app: FastifyInstance, service: ErrorReportService): void {
  app.post(
    ERROR_REPORT_API_PATHS.create,
    {
      bodyLimit: BODY_LIMIT_BYTES,
      config: { rateLimit: { max: REPORTS_PER_WINDOW, timeWindow: RATE_LIMIT_WINDOW } },
    },
    async (request, reply) => {
      const { authorization } = request.headers;
      if (!authorization?.startsWith(BEARER_PREFIX)) {
        throw new AppError(ErrorCode.LICENSE_INVALID);
      }
      await service.submit(
        authorization.slice(BEARER_PREFIX.length),
        parseBody(errorReportBodySchema, request.body),
      );
      return reply.status(HTTP_NO_CONTENT).send();
    },
  );
}
