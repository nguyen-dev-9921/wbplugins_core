import { ErrorCode } from '#errors/error-codes';
import type { Database, Queryable } from '#db/client';
import type { AuditAction } from '#db/schema';
import { AppError } from '#errors/app-error';
import type { ShopRepository } from '#modules/shop/shop.repository';
import { normalizeLicenseKey } from './license-key';
import type { LicenseTokenInput, SignLicenseToken } from './license-token';
import type { LicenseRepository, LicenseRow } from './license.repository';

export interface LicenseServiceDeps {
  db: Database;
  repo: LicenseRepository;
  shopRepo: ShopRepository;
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

export type DeviceChange = (tx: Queryable, license: LicenseRow) => Promise<ErrorCode | null>;

interface Failure {
  ok: false;
  errorCode: ErrorCode;
  licenseId: number | null;
}

type Check = { ok: true; license: LicenseRow } | Failure;
type Outcome = { ok: true; claims: LicenseTokenInput } | Failure;

function fail(errorCode: ErrorCode, licenseId: number | null): Failure {
  return { ok: false, errorCode, licenseId };
}

export class LicenseService {
  readonly #deps: LicenseServiceDeps;

  constructor(deps: LicenseServiceDeps) {
    this.#deps = deps;
  }

  async activate(input: ActivateInput, meta: RequestMeta): Promise<LicenseGrant> {
    const outcome = await this.#deps.db.transaction(async (tx) => {
      const usable = await this.#findUsable(tx, input.key, { forUpdate: true });
      const check = usable.ok ? await this.#bindDevice(tx, usable.license, input) : usable;
      await this.#audit(tx, 'activate', check, input.deviceHash, meta);
      return this.#readGrant(tx, check, input.deviceHash);
    });
    return this.#sign(outcome);
  }

  async validate(input: DeviceCheckInput): Promise<LicenseGrant> {
    const { db } = this.#deps;
    const usable = await this.#findUsable(db, input.key, { forUpdate: false });
    const check = usable.ok
      ? await this.#matchDevice(db, usable.license, input.deviceHash)
      : usable;
    return this.#sign(await this.#readGrant(db, check, input.deviceHash));
  }

  async changeOnDevice(
    action: AuditAction,
    input: DeviceCheckInput,
    meta: RequestMeta,
    change: DeviceChange,
  ): Promise<LicenseGrant> {
    const outcome = await this.#deps.db.transaction(async (tx) => {
      const usable = await this.#findUsable(tx, input.key, { forUpdate: true });
      let check = usable.ok
        ? await this.#matchDevice(tx, usable.license, input.deviceHash)
        : usable;
      if (check.ok) {
        const errorCode = await change(tx, check.license);
        if (errorCode !== null) check = fail(errorCode, check.license.id);
      }
      await this.#audit(tx, action, check, input.deviceHash, meta);
      return this.#readGrant(tx, check, input.deviceHash);
    });
    return this.#sign(outcome);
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

  async #findUsable(db: Queryable, key: string, options: { forUpdate: boolean }): Promise<Check> {
    const license = await this.#deps.repo.findByKey(db, normalizeLicenseKey(key), options);
    if (!license) return fail(ErrorCode.LICENSE_INVALID, null);
    if (license.status === 'revoked') return fail(ErrorCode.LICENSE_REVOKED, license.id);
    if (license.expiresAt.getTime() <= this.#deps.now().getTime()) {
      return fail(ErrorCode.LICENSE_EXPIRED, license.id);
    }
    return { ok: true, license };
  }

  async #bindDevice(tx: Queryable, license: LicenseRow, input: ActivateInput): Promise<Check> {
    const { repo } = this.#deps;
    const { deviceHash, deviceName } = input;
    if (await repo.findActivation(tx, license.id, deviceHash)) {
      return this.#matchDevice(tx, license, deviceHash);
    }
    if ((await repo.countActivations(tx, license.id)) >= license.maxDevices) {
      return fail(ErrorCode.LICENSE_OTHER_DEVICE, license.id);
    }
    await repo.insertActivation(tx, { licenseId: license.id, deviceHash, deviceName });
    return { ok: true, license };
  }

  async #matchDevice(db: Queryable, license: LicenseRow, deviceHash: string): Promise<Check> {
    const { repo } = this.#deps;
    if (!(await repo.findActivation(db, license.id, deviceHash))) {
      return this.#unknownDevice(db, license);
    }
    await repo.touchActivation(db, license.id, deviceHash);
    return { ok: true, license };
  }

  async #unknownDevice(db: Queryable, license: LicenseRow): Promise<Failure> {
    const used = await this.#deps.repo.countActivations(db, license.id);
    const isFull = used >= license.maxDevices;
    return fail(
      isFull ? ErrorCode.LICENSE_OTHER_DEVICE : ErrorCode.LICENSE_NOT_ACTIVATED,
      license.id,
    );
  }

  async #unbindDevice(tx: Queryable, license: LicenseRow, deviceHash: string): Promise<Check> {
    const { repo } = this.#deps;
    if (await repo.findActivation(tx, license.id, deviceHash)) {
      await repo.deleteActivation(tx, license.id, deviceHash);
      return { ok: true, license };
    }
    if ((await repo.countActivations(tx, license.id)) === 0) return { ok: true, license };
    return this.#unknownDevice(tx, license);
  }

  async #readGrant(db: Queryable, check: Check, deviceHash: string): Promise<Outcome> {
    if (!check.ok) return check;
    const { shopRepo } = this.#deps;
    const { license } = check;
    return {
      ok: true,
      claims: {
        licenseId: String(license.id),
        deviceHash,
        licenseExpiresAt: license.expiresAt,
        maxShops: license.maxShops,
        usedShops: await shopRepo.countUsed(db, license.id),
        shops: await shopRepo.listForDevice(db, license.id, deviceHash),
      },
    };
  }

  async #sign(outcome: Outcome): Promise<LicenseGrant> {
    if (!outcome.ok) throw new AppError(outcome.errorCode);
    const token = await this.#deps.signToken(outcome.claims);
    return { token, licenseExpiresAt: outcome.claims.licenseExpiresAt };
  }

  async #audit(
    tx: Queryable,
    action: AuditAction,
    check: Check,
    deviceHash: string,
    meta: RequestMeta,
  ): Promise<void> {
    const licenseId = check.ok ? check.license.id : check.licenseId;
    if (licenseId === null) return;
    await this.#deps.repo.insertAudit(tx, {
      licenseId,
      action,
      errorCode: check.ok ? null : check.errorCode,
      deviceHash,
      ip: meta.ip,
    });
  }
}
