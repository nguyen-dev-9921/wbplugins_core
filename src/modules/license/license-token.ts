import { SignJWT, importPKCS8 } from 'jose';
import { TOKEN_ALGORITHM, TOKEN_AUDIENCE, TOKEN_ISSUER } from './license.types';
import { toEpochSeconds } from '#lib/dates';

export interface LicenseTokenInput {
  licenseId: string;
  deviceHash: string;
  licenseExpiresAt: Date;
  maxShops: number;
  usedShops: number;
  shops: string[];
}

export type SignLicenseToken = (input: LicenseTokenInput) => Promise<string>;

export function decodeBase64Pem(value: string): string {
  return Buffer.from(value, 'base64').toString('utf8');
}

export async function createTokenSigner(
  privateKeyPem: string,
  ttlSeconds: number,
  now: () => Date,
): Promise<SignLicenseToken> {
  const privateKey = await importPKCS8(privateKeyPem, TOKEN_ALGORITHM);

  return async ({ licenseId, deviceHash, licenseExpiresAt, ...limits }) => {
    const issuedAt = toEpochSeconds(now());
    const licenseExpiry = toEpochSeconds(licenseExpiresAt);
    return new SignJWT({ dev: deviceHash, lexp: licenseExpiry, ...limits })
      .setProtectedHeader({ alg: TOKEN_ALGORITHM, typ: 'JWT' })
      .setSubject(licenseId)
      .setIssuer(TOKEN_ISSUER)
      .setAudience(TOKEN_AUDIENCE)
      .setIssuedAt(issuedAt)
      .setExpirationTime(Math.min(issuedAt + ttlSeconds, licenseExpiry))
      .sign(privateKey);
  };
}
