import type { FastifyInstance } from 'fastify';
import { LICENSE_API_PATHS, type LicenseGrantResponse } from './license.types';
import { parseBody } from '#http/parse-body';
import type { LicenseGrant, LicenseService } from './license.service';
import { activateBodySchema, deactivateBodySchema, validateBodySchema } from './license.schemas';

const HTTP_NO_CONTENT = 204;

export function toGrantResponse(grant: LicenseGrant): LicenseGrantResponse {
  return { token: grant.token, expiresAt: grant.licenseExpiresAt.toISOString() };
}

export function registerLicenseRoutes(app: FastifyInstance, service: LicenseService): void {
  app.post(LICENSE_API_PATHS.activate, async (request) => {
    const body = parseBody(activateBodySchema, request.body);
    return toGrantResponse(await service.activate(body, { ip: request.ip }));
  });

  app.post(LICENSE_API_PATHS.validate, async (request) => {
    const body = parseBody(validateBodySchema, request.body);
    return toGrantResponse(await service.validate(body));
  });

  app.post(LICENSE_API_PATHS.deactivate, async (request, reply) => {
    const body = parseBody(deactivateBodySchema, request.body);
    await service.deactivate(body, { ip: request.ip });
    return reply.code(HTTP_NO_CONTENT).send();
  });
}
