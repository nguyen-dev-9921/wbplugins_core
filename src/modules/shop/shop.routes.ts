import type { FastifyInstance } from 'fastify';
import { parseBody } from '#http/parse-body';
import { toGrantResponse } from '#modules/license/license.routes';
import { shopSlotBodySchema } from './shop.schemas';
import type { ShopService } from './shop.service';
import { SHOP_API_PATHS } from './shop.types';

export function registerShopRoutes(app: FastifyInstance, service: ShopService): void {
  app.post(SHOP_API_PATHS.register, async (request) => {
    const body = parseBody(shopSlotBodySchema, request.body);
    return toGrantResponse(await service.register(body, { ip: request.ip }));
  });

  app.post(SHOP_API_PATHS.release, async (request) => {
    const body = parseBody(shopSlotBodySchema, request.body);
    return toGrantResponse(await service.release(body, { ip: request.ip }));
  });
}
