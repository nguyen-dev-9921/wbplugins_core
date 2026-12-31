import { setTimeout as delay } from 'node:timers/promises';
import { normalizeLicenseKey } from '#modules/license/license-key';
import type { ServerFailure } from './server-alert.service';

const LOOKUP_TIMEOUT_MS = 3_000;
const KEY_TAIL_LENGTH = 4;

export type FindLicenseByKey = (
  key: string,
) => Promise<{ id: number; identity: string | null } | null>;

export async function describeCustomer(
  rawKey: string,
  findLicense: FindLicenseByKey,
): Promise<string> {
  const key = normalizeLicenseKey(rawKey);
  const tail = `key ···${key.slice(-KEY_TAIL_LENGTH)}`;
  const timeout = delay(LOOKUP_TIMEOUT_MS, undefined, { ref: false }).then(() => {
    throw new Error('lookup timed out');
  });
  try {
    const license = await Promise.race([findLicense(key), timeout]);
    if (!license) return `${tail}, không có trong database`;
    return `${license.identity ?? `#${String(license.id)}`} (${tail})`;
  } catch {
    return `${tail}, không tra được tên vì database lỗi`;
  }
}

export function createFailureReporter(
  report: (failure: ServerFailure) => Promise<void>,
  findLicense: FindLicenseByKey,
) {
  return async ({ licenseKey, ...failure }: ServerFailure): Promise<void> => {
    if (licenseKey === undefined) return report(failure);
    return report({ ...failure, customer: await describeCustomer(licenseKey, findLicense) });
  };
}
