import type { FastifyInstance } from 'fastify';
import { parseBody } from '#http/parse-body';
import { leadBodySchema } from './lead.schemas';
import type { LeadService } from './lead.service';
import { LEAD_API_PATHS } from './lead.types';

const LEADS_PER_WINDOW = 5;
const RATE_LIMIT_WINDOW = '1 minute';
const HTTP_NO_CONTENT = 204;

export function registerLeadRoutes(
  app: FastifyInstance,
  service: LeadService,
  webOrigin: string,
): void {
  void app.register((scope, _options, done) => {
    scope.addHook('onRequest', (_request, reply, next) => {
      void reply.header('access-control-allow-origin', webOrigin).header('vary', 'origin');
      next();
    });

    scope.options(LEAD_API_PATHS.create, (_request, reply) =>
      reply
        .header('access-control-allow-methods', 'POST')
        .header('access-control-allow-headers', 'content-type')
        .status(HTTP_NO_CONTENT)
        .send(),
    );

    scope.post(
      LEAD_API_PATHS.create,
      { config: { rateLimit: { max: LEADS_PER_WINDOW, timeWindow: RATE_LIMIT_WINDOW } } },
      async (request, reply) => {
        await service.create(parseBody(leadBodySchema, request.body));
        return reply.status(HTTP_NO_CONTENT).send();
      },
    );
    done();
  });
}
