import { createHash, randomBytes } from 'node:crypto';

export const LICENSE_KEY_PREFIX = 'WBP';
export const LICENSE_KEY_GROUP_COUNT = 4;
export const LICENSE_KEY_GROUP_LENGTH = 4;
export const CROCKFORD_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const LICENSE_KEY_PATTERN = /^WBP(?:-[0-9A-HJKMNP-TV-Z]{4}){4}$/;

const BODY_LENGTH = LICENSE_KEY_GROUP_COUNT * LICENSE_KEY_GROUP_LENGTH;

export function formatLicenseKey(body: string): string {
  const groups: string[] = [];
  for (let start = 0; start < body.length; start += LICENSE_KEY_GROUP_LENGTH) {
    groups.push(body.slice(start, start + LICENSE_KEY_GROUP_LENGTH));
  }
  return [LICENSE_KEY_PREFIX, ...groups].join('-');
}

export function normalizeLicenseKey(input: string): string {
  const compact = input.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (!compact.startsWith(LICENSE_KEY_PREFIX)) {
    return compact;
  }
  const body = compact.slice(LICENSE_KEY_PREFIX.length).replace(/O/g, '0').replace(/[IL]/g, '1');
  return body.length === BODY_LENGTH ? formatLicenseKey(body) : compact;
}

export function isLicenseKeyFormat(key: string): boolean {
  return LICENSE_KEY_PATTERN.test(key);
}

const BITS_PER_CHAR = 5;
const KEY_HINT_LENGTH = 4;
const RANDOM_BYTES = (BODY_LENGTH * BITS_PER_CHAR) / 8;

export function generateLicenseKey(): string {
  let body = '';
  let buffer = 0;
  let bufferedBits = 0;
  for (const byte of randomBytes(RANDOM_BYTES)) {
    buffer = ((buffer << 8) | byte) & 0xffff;
    bufferedBits += 8;
    while (bufferedBits >= BITS_PER_CHAR) {
      bufferedBits -= BITS_PER_CHAR;
      body += CROCKFORD_ALPHABET.charAt((buffer >>> bufferedBits) & 0b11111);
    }
  }
  return formatLicenseKey(body);
}

export function hashLicenseKey(key: string): string {
  return createHash('sha256').update(normalizeLicenseKey(key)).digest('hex');
}

export function licenseKeyHint(key: string): string {
  return normalizeLicenseKey(key).slice(-KEY_HINT_LENGTH);
}
