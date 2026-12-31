import { ErrorCode } from '#errors/error-codes';
import type { Database, Queryable } from '#db/client';
import type { AuditAction } from '#db/schema';
import { AppError } from '#errors/app-error';
import { addMonths, laterOf } from '#lib/dates';
import type { ShopRepository } from '#modules/shop/shop.repository';
import { generateLicenseKey } from './license-key';
import { createdNotice, extendedNotice, revokedNotice } from './license-notices';
import type {
  ActivationRow,
  AuditRecord,
  LicenseDetails,
  LicenseLimits,
  LicenseRepository,
  LicenseRow,
} from './license.repository';

export interface LicenseAdminServiceDeps {
  db: Database;
  repo: LicenseRepository;
  shopRepo: ShopRepository;
  now: () => Date;
  adminId?: number;
  adminEmail?: string;
  notify?: (text: string) => Promise<unknown>;
}

export interface CreateLicenseInput extends Partial<LicenseLimits> {
  expiresAt: Date;
  note: string | null;
  identity?: string | null;
}

export interface CreatedLicense {
  id: number;
  key: string;
  expiresAt: Date;
}

export interface LicenseSummary extends LicenseRow {
  usedDevices: number;
  usedShops: number;
  lastSeenAt: Date | null;
}

export interface LicenseDevice extends ActivationRow {
  shopCount: number;
}

const DEFAULT_LIMIT = 1;
const COMMAND_LINE_ACTOR = 'lệnh trên server';

function normalizeIdentity(identity: string): string {
  return identity.trim().toLowerCase();
}

export class LicenseAdminService {
  readonly #deps: LicenseAdminServiceDeps;

  constructor(deps: LicenseAdminServiceDeps) {
    this.#deps = deps;
  }

  actingAs(adminId: number, adminEmail: string): LicenseAdminService {
    return new LicenseAdminService({ ...this.#deps, adminId, adminEmail });
  }

  async create(input: CreateLicenseInput): Promise<CreatedLicense> {
    const { db, repo } = this.#deps;
    const key = generateLicenseKey();
    const license = await db.transaction(async (tx) => {
      const inserted = await repo.insertLicenseIfIdentityFree(tx, {
        key,
        identity: input.identity ? normalizeIdentity(input.identity) : null,
        expiresAt: input.expiresAt,
        note: input.note,
        maxDevices: input.maxDevices ?? DEFAULT_LIMIT,
        maxShops: input.maxShops ?? DEFAULT_LIMIT,
      });
      if (!inserted) throw new AppError(ErrorCode.LICENSE_IDENTITY_TAKEN);
      await this.#audit(tx, inserted.id, 'admin_create');
      return inserted;
    });
    await this.#announce(createdNotice(license));
    return { id: license.id, key, expiresAt: license.expiresAt };
  }

  async extend(id: number, months: number): Promise<LicenseRow> {
    const extended = await this.#changeLicense(id, 'admin_extend', async (tx, license) => {
      const expiresAt = addMonths(laterOf(license.expiresAt, this.#deps.now()), months);
      await this.#deps.repo.updateExpiry(tx, id, expiresAt);
      return { ...license, expiresAt };
    });
    await this.#announce(extendedNotice(extended, months));
    return extended;
  }

  async revoke(id: number): Promise<LicenseRow> {
    const revoked = await this.#changeLicense(id, 'admin_revoke', async (tx, license) => {
      await this.#deps.repo.updateStatus(tx, id, 'revoked');
      return { ...license, status: 'revoked' as const };
    });
    await this.#announce(revokedNotice(revoked));
    return revoked;
  }

  async setLimits(id: number, changes: Partial<LicenseLimits>): Promise<LicenseRow> {
    return this.#changeLicense(id, 'admin_limits', async (tx, license) => {
      const limits = {
        maxDevices: changes.maxDevices ?? license.maxDevices,
        maxShops: changes.maxShops ?? license.maxShops,
      };
      await this.#deps.repo.updateLimits(tx, id, limits);
      return { ...license, ...limits };
    });
  }

  async update(id: number, details: LicenseDetails): Promise<LicenseRow> {
    return this.#changeLicense(id, 'admin_edit', async (tx, license) => {
      const changes = {
        ...details,
        identity: details.identity ? normalizeIdentity(details.identity) : null,
      };
      const isSaved = await this.#deps.repo.updateDetailsIfIdentityFree(tx, id, changes);
      if (!isSaved) throw new AppError(ErrorCode.LICENSE_IDENTITY_TAKEN);
      return { ...license, ...changes };
    });
  }

  async resetDevice(id: number, devicePrefix?: string): Promise<boolean> {
    return this.#changeLicense(id, 'admin_reset_device', async (tx) => {
      const { repo } = this.#deps;
      const devices = await repo.listActivations(tx, id);
      const targets = devices.filter((device) => device.deviceHash.startsWith(devicePrefix ?? ''));
      for (const device of targets) await repo.deleteActivation(tx, id, device.deviceHash);
      return targets.length > 0;
    });
  }

  async devices(id: number): Promise<LicenseDevice[]> {
    const { db, repo, shopRepo } = this.#deps;
    const activations = await repo.listActivations(db, id);
    return Promise.all(
      activations.map(async (activation) => {
        const shops = await shopRepo.listForDevice(db, id, activation.deviceHash);
        return { ...activation, shopCount: shops.length };
      }),
    );
  }

  async find(id: number): Promise<LicenseSummary> {
    const { db, repo } = this.#deps;
    const license = await repo.findById(db, id, { forUpdate: false });
    if (!license) throw new AppError(ErrorCode.LICENSE_INVALID, `License #${String(id)} not found`);
    const [summary] = await this.#summarize([license]);
    if (!summary) throw new AppError(ErrorCode.SERVER_ERROR);
    return summary;
  }

  async history(id: number, limit: number): Promise<AuditRecord[]> {
    return this.#deps.repo.listAudit(this.#deps.db, id, limit);
  }

  async list(): Promise<LicenseSummary[]> {
    return this.#summarize(await this.#deps.repo.list(this.#deps.db));
  }

  async findByIdentity(identity: string): Promise<LicenseSummary[]> {
    const { db, repo } = this.#deps;
    return this.#summarize(await repo.list(db, normalizeIdentity(identity)));
  }

  async #summarize(licenses: LicenseRow[]): Promise<LicenseSummary[]> {
    const { db, repo, shopRepo } = this.#deps;
    return Promise.all(
      licenses.map(async (license) => ({
        ...license,
        usedDevices: await repo.countActivations(db, license.id),
        usedShops: await shopRepo.countUsed(db, license.id),
        lastSeenAt: await repo.lastSeen(db, license.id),
      })),
    );
  }

  async #announce(notice: string): Promise<void> {
    const { notify, adminEmail } = this.#deps;
    await notify?.(`${notice}\nBởi ${adminEmail ?? COMMAND_LINE_ACTOR}`);
  }

  async #changeLicense<T>(
    id: number,
    action: AuditAction,
    change: (tx: Queryable, license: LicenseRow) => Promise<T>,
  ): Promise<T> {
    const { db, repo } = this.#deps;
    return db.transaction(async (tx) => {
      const license = await repo.findById(tx, id, { forUpdate: true });
      if (!license)
        throw new AppError(ErrorCode.LICENSE_INVALID, `License #${String(id)} not found`);
      const result = await change(tx, license);
      await this.#audit(tx, id, action);
      return result;
    });
  }

  async #audit(tx: Queryable, licenseId: number, action: AuditAction): Promise<void> {
    await this.#deps.repo.insertAudit(tx, {
      licenseId,
      action,
      errorCode: null,
      deviceHash: null,
      ip: null,
      adminId: this.#deps.adminId ?? null,
    });
  }
}
