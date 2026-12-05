import { ErrorCode } from '#errors/error-codes';
import type { Database, Queryable } from '#db/client';
import type { AuditAction } from '#db/schema';
import { AppError } from '#errors/app-error';
import { normalizeLicenseKey } from './license-key';
import type { SignLicenseToken } from './license-token';
import type { LicenseRepository, LicenseRow } from './license.repository';

export interface LicenseServiceDeps {
  db: Database;
  repo: LicenseRepository;
  signToken: SignLicenseToken;
  now: () => Date;
}

export interface DeviceCheckInput {
  key: string;
  deviceHash: string;
}

export interface ActivateInput extends DeviceCheckInput {
  deviceName: string;
}

export interface RequestMeta {
  ip: string | null;
}

export interface LicenseGrant {
  token: string;
  licenseExpiresAt: Date;
}

type Check =
  { ok: true; license: LicenseRow } | { ok: false; errorCode: ErrorCode; licenseId: number | null };

function fail(errorCode: ErrorCode, licenseId: number | null): Check {
  return { ok: false, errorCode, licenseId };
}

export class LicenseService {
  readonly #deps: LicenseServiceDeps;

  constructor(deps: LicenseServiceDeps) {
    this.#deps = deps;
  }

  async activate(input: ActivateInput, meta: RequestMeta): Promise<LicenseGrant> {
    const { db, repo } = this.#deps;
    const check = await db.transaction(async (tx) => {
      const license = await repo.findByKey(tx, normalizeLicenseKey(input.key), { forUpdate: true });
      const usable = this.#checkUsable(license);
      const result = usable.ok ? await this.#bindDevice(tx, usable.license, input) : usable;
      await this.#audit(tx, 'activate', result, input.deviceHash, meta);
      return result;
    });
    return this.#grantOrThrow(check, input.deviceHash);
  }

  async validate(input: DeviceCheckInput): Promise<LicenseGrant> {
    const { db, repo } = this.#deps;
    const license = await repo.findByKey(db, normalizeLicenseKey(input.key), { forUpdate: false });
    const usable = this.#checkUsable(license);
    const check = usable.ok
      ? await this.#matchDevice(db, usable.license, input.deviceHash)
      : usable;
    return this.#grantOrThrow(check, input.deviceHash);
  }

  async deactivate(input: DeviceCheckInput, meta: RequestMeta): Promise<void> {
    const { db, repo } = this.#deps;
    const check = await db.transaction(async (tx) => {
      const license = await repo.findByKey(tx, normalizeLicenseKey(input.key), { forUpdate: true });
      const result = license
        ? await this.#unbindDevice(tx, license, input.deviceHash)
        : fail(ErrorCode.LICENSE_INVALID, null);
      await this.#audit(tx, 'deactivate', result, input.deviceHash, meta);
      return result;
    });
    if (!check.ok) throw new AppError(check.errorCode);
  }

  #checkUsable(license: LicenseRow | null): Check {
    if (!license) return fail(ErrorCode.LICENSE_INVALID, null);
    if (license.status === 'revoked') return fail(ErrorCode.LICENSE_REVOKED, license.id);
    if (license.expiresAt.getTime() <= this.#deps.now().getTime()) {
      return fail(ErrorCode.LICENSE_EXPIRED, license.id);
    }
    return { ok: true, license };
  }

  async #bindDevice(tx: Queryable, license: LicenseRow, input: ActivateInput): Promise<Check> {
    const { repo } = this.#deps;
    const bound = await repo.insertActivationIfAbsent(
      tx,
      license.id,
      input.deviceHash,
      input.deviceName,
    );
    if (bound) return { ok: true, license };
    return this.#matchDevice(tx, license, input.deviceHash);
  }

  async #matchDevice(db: Queryable, license: LicenseRow, deviceHash: string): Promise<Check> {
    const { repo } = this.#deps;
    const activation = await repo.findActivation(db, license.id);
    if (!activation) return fail(ErrorCode.LICENSE_NOT_ACTIVATED, license.id);
    if (activation.deviceHash !== deviceHash) {
      return fail(ErrorCode.LICENSE_OTHER_DEVICE, license.id);
    }
    await repo.touchActivation(db, license.id);
    return { ok: true, license };
  }

  async #unbindDevice(tx: Queryable, license: LicenseRow, deviceHash: string): Promise<Check> {
    const { repo } = this.#deps;
    const activation = await repo.findActivation(tx, license.id);
    if (activation && activation.deviceHash !== deviceHash) {
      return fail(ErrorCode.LICENSE_OTHER_DEVICE, license.id);
    }
    if (activation) await repo.deleteActivation(tx, license.id);
    return { ok: true, license };
  }

  async #grantOrThrow(check: Check, deviceHash: string): Promise<LicenseGrant> {
    if (!check.ok) throw new AppError(check.errorCode);
    const { license } = check;
    const token = await this.#deps.signToken({
      licenseId: String(license.id),
      deviceHash,
      licenseExpiresAt: license.expiresAt,
    });
    return { token, licenseExpiresAt: license.expiresAt };
  }

  async #audit(
    tx: Queryable,
    action: AuditAction,
    check: Check,
    deviceHash: string,
    meta: RequestMeta,
  ): Promise<void> {
    await this.#deps.repo.insertAudit(tx, {
      licenseId: check.ok ? check.license.id : check.licenseId,
      action,
      errorCode: check.ok ? null : check.errorCode,
      deviceHash,
      ip: meta.ip,
    });
  }
}
