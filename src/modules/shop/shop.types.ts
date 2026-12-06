import type { LicenseGrantResponse, ValidateRequest } from '#modules/license/license.types';

export const SHOP_API_PATHS = {
  register: '/v1/shops/register',
  release: '/v1/shops/release',
} as const;

export const SHOP_HASH_PATTERN = /^[0-9a-f]{64}$/;

export interface ShopSlotRequest extends ValidateRequest {
  shopHash: string;
}

export type ShopSlotResponse = LicenseGrantResponse;
