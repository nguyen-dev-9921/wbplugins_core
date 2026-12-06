export const LICENSE_API_PATHS = {
  activate: '/v1/license/activate',
  validate: '/v1/license/validate',
  deactivate: '/v1/license/deactivate',
} as const;

export const DEVICE_HASH_PATTERN = /^[0-9a-f]{64}$/;
export const DEVICE_NAME_MAX_LENGTH = 100;

export interface ActivateRequest {
  key: string;
  deviceHash: string;
  deviceName: string;
}

export interface ValidateRequest {
  key: string;
  deviceHash: string;
}

export type DeactivateRequest = ValidateRequest;

export interface LicenseGrantResponse {
  token: string;
  expiresAt: string;
}

export type ActivateResponse = LicenseGrantResponse;
export type ValidateResponse = LicenseGrantResponse;

export const TOKEN_ALGORITHM = 'EdDSA';
export const TOKEN_ISSUER = 'wbplugins-license';
export const TOKEN_AUDIENCE = 'wbplugins-app';

export interface LicenseTokenClaims {
  sub: string;
  dev: string;
  lexp: number;
  maxShops: number;
  usedShops: number;
  shops: string[];
  iss: typeof TOKEN_ISSUER;
  aud: typeof TOKEN_AUDIENCE;
  iat: number;
  exp: number;
}
