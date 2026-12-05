import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { ErrorCode } from './errors/error-codes';
import { AppError } from './errors/app-error';
import { errorHandler, notFoundHandler } from './http/error-handler';
import { registerLicenseRoutes } from './modules/license/license.routes';
import type { LicenseService } from './modules/license/license.service';

const BODY_LIMIT_BYTES = 16 * 1024;
const RATE_LIMIT_WINDOW = '1 minute';

export interface AppDeps {
  licenseService: LicenseService;
  pingDatabase: () => Promise<void>;
  rateLimitMax: number;
  trustProxy: boolean;
  logger: FastifyServerOptions['logger'];
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: deps.logger,
    trustProxy: deps.trustProxy,
    bodyLimit: BODY_LIMIT_BYTES,
  });

  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler(notFoundHandler);

  await app.register(rateLimit, {
    max: deps.rateLimitMax,
    timeWindow: RATE_LIMIT_WINDOW,
    errorResponseBuilder: () => new AppError(ErrorCode.RATE_LIMITED),
  });

  app.get('/health', async () => {
    await deps.pingDatabase();
    return { status: 'ok' };
  });

  registerLicenseRoutes(app, deps.licenseService);

  return app;
}
