import { z } from 'zod';
import { deviceHash, licenseKey } from '#modules/license/license.schemas';
import { SHOP_HASH_PATTERN, type ShopSlotRequest } from './shop.types';

export const shopSlotBodySchema = z.object({
  key: licenseKey,
  deviceHash,
  shopHash: z.string().regex(SHOP_HASH_PATTERN),
}) satisfies z.ZodType<ShopSlotRequest>;
