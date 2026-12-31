import type { FastifyInstance, FastifyRequest } from 'fastify';
import { AppError } from '#errors/app-error';
import { ErrorCode } from '#errors/error-codes';
import { parseBody } from '#http/parse-body';
import { SESSION_TTL_MS, type AdminAuthService } from './admin-auth.service';
import { readSessionToken, sessionCookie } from './admin-cookie';
import type { AdminPanelService } from './admin-panel.service';
import {
  createBodySchema,
  extendBodySchema,
  licenseParamsSchema,
  loginBodySchema,
  resetDeviceBodySchema,
  updateBodySchema,
} from './admin.schemas';
import { ADMIN_API_PATHS, ADMIN_REQUEST_HEADER } from './admin.types';

const LOGINS_PER_WINDOW = 5;
const REQUESTS_PER_WINDOW = 120;
const RATE_LIMIT_WINDOW = '1 minute';
const HTTP_NO_CONTENT = 204;
const MS_PER_SECOND = 1000;

const limited = (max: number) => ({
  config: { rateLimit: { max, timeWindow: RATE_LIMIT_WINDOW } },
});

export interface AdminRouteServices {
  auth: AdminAuthService;
  panel: AdminPanelService;
}

export function registerAdminRoutes(app: FastifyInstance, services: AdminRouteServices): void {
  const { auth, panel } = services;

  function requireToken(request: FastifyRequest): string {
    const token = readSessionToken(request.headers.cookie);
    if (!token) throw new AppError(ErrorCode.ADMIN_SESSION_INVALID);
    return token;
  }

  const requireAdmin = (request: FastifyRequest) => auth.authenticate(requireToken(request));
  const idOf = (request: FastifyRequest) => parseBody(licenseParamsSchema, request.params).id;

  void app.register((scope, _options, done) => {
    scope.addHook('onRequest', (request, reply, next) => {
      void reply.header('cache-control', 'no-store');
      if (request.method !== 'GET' && request.headers[ADMIN_REQUEST_HEADER] === undefined) {
        next(new AppError(ErrorCode.REQUEST_INVALID));
        return;
      }
      next();
    });

    scope.post(ADMIN_API_PATHS.login, limited(LOGINS_PER_WINDOW), async (request, reply) => {
      const { email, password } = parseBody(loginBodySchema, request.body);
      const session = await auth.login(email, password, request.ip);
      void reply.header('set-cookie', sessionCookie(session.token, SESSION_TTL_MS / MS_PER_SECOND));
      return { email: session.email };
    });

    scope.post(ADMIN_API_PATHS.logout, limited(REQUESTS_PER_WINDOW), async (request, reply) => {
      await auth.logout(requireToken(request));
      return reply.header('set-cookie', sessionCookie('', 0)).status(HTTP_NO_CONTENT).send();
    });

    scope.get(ADMIN_API_PATHS.me, limited(REQUESTS_PER_WINDOW), async (request) => ({
      email: (await requireAdmin(request)).email,
    }));

    scope.get(ADMIN_API_PATHS.licenses, limited(REQUESTS_PER_WINDOW), async (request) => {
      await requireAdmin(request);
      return panel.list();
    });

    scope.post(ADMIN_API_PATHS.licenses, limited(REQUESTS_PER_WINDOW), async (request) => {
      const admin = await requireAdmin(request);
      return panel.create(admin, parseBody(createBodySchema, request.body));
    });

    scope.get(ADMIN_API_PATHS.license, limited(REQUESTS_PER_WINDOW), async (request) => {
      await requireAdmin(request);
      return panel.detail(idOf(request));
    });

    scope.get(ADMIN_API_PATHS.key, limited(REQUESTS_PER_WINDOW), async (request) => {
      await requireAdmin(request);
      return { key: await panel.key(idOf(request)) };
    });

    scope.put(ADMIN_API_PATHS.license, limited(REQUESTS_PER_WINDOW), async (request, reply) => {
      const admin = await requireAdmin(request);
      await panel.update(admin, idOf(request), parseBody(updateBodySchema, request.body));
      return reply.status(HTTP_NO_CONTENT).send();
    });

    scope.post(ADMIN_API_PATHS.extend, limited(REQUESTS_PER_WINDOW), async (request, reply) => {
      const admin = await requireAdmin(request);
      const { months } = parseBody(extendBodySchema, request.body);
      await panel.extend(admin, idOf(request), months);
      return reply.status(HTTP_NO_CONTENT).send();
    });

    scope.post(ADMIN_API_PATHS.revoke, limited(REQUESTS_PER_WINDOW), async (request, reply) => {
      const admin = await requireAdmin(request);
      await panel.revoke(admin, idOf(request));
      return reply.status(HTTP_NO_CONTENT).send();
    });

    scope.post(
      ADMIN_API_PATHS.resetDevice,
      limited(REQUESTS_PER_WINDOW),
      async (request, reply) => {
        const admin = await requireAdmin(request);
        const { deviceHash } = parseBody(resetDeviceBodySchema, request.body);
        await panel.resetDevice(admin, idOf(request), deviceHash);
        return reply.status(HTTP_NO_CONTENT).send();
      },
    );
    done();
  });
}
