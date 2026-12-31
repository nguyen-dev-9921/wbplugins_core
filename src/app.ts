import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { ErrorCode } from './errors/error-codes';
import { AppError } from './errors/app-error';
import {
  createErrorHandler,
  notFoundHandler,
  type ReportServerFailure,
} from './http/error-handler';
import { registerAdminRoutes, type AdminRouteServices } from './modules/admin/admin.routes';
import { registerErrorReportRoutes } from './modules/error-report/error-report.routes';
import type { ErrorReportService } from './modules/error-report/error-report.service';
import { registerLeadRoutes } from './modules/lead/lead.routes';
import type { LeadService } from './modules/lead/lead.service';
import { registerTelegramWebhookRoutes } from './modules/lead/telegram-webhook.routes';
import { registerLicenseRoutes } from './modules/license/license.routes';
import type { LicenseService } from './modules/license/license.service';
import { registerShopRoutes } from './modules/shop/shop.routes';
import type { ShopService } from './modules/shop/shop.service';

const BODY_LIMIT_BYTES = 16 * 1024;
const RATE_LIMIT_WINDOW = '1 minute';

export interface AppDeps {
  licenseService: LicenseService;
  shopService: ShopService;
  leadService: LeadService;
  errorReportService: ErrorReportService;
  admin: AdminRouteServices;
  webOrigin: string;
  telegramWebhookSecret?: string | undefined;
  pingDatabase: () => Promise<void>;
  rateLimitMax: number;
  trustProxy: boolean;
  logger: FastifyBaseLogger | false;
  reportServerFailure: ReportServerFailure;
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    ...(deps.logger ? { loggerInstance: deps.logger } : { logger: false }),
    trustProxy: deps.trustProxy,
    bodyLimit: BODY_LIMIT_BYTES,
  });

  app.setErrorHandler(createErrorHandler(deps.reportServerFailure));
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
  registerShopRoutes(app, deps.shopService);
  registerLeadRoutes(app, deps.leadService, deps.webOrigin);
  registerTelegramWebhookRoutes(app, deps.leadService, deps.telegramWebhookSecret);
  registerErrorReportRoutes(app, deps.errorReportService);
  registerAdminRoutes(app, deps.admin);

  return app;
}
