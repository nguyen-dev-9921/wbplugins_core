import { ErrorCode } from '#errors/error-codes';
import type { Database, Queryable } from '#db/client';
import type { AuditAction } from '#db/schema';
import { AppError } from '#errors/app-error';
import { addMonths, laterOf } from '#lib/dates';
import { generateLicenseKey } from './license-key';
import type { LicenseRepository, LicenseRow, LicenseWithActivation } from './license.repository';

export interface LicenseAdminServiceDeps {
  db: Database;
  repo: LicenseRepository;
  now: () => Date;
}

export interface CreateLicenseInput {
  expiresAt: Date;
  note: string | null;
  identity?: string | null;
}

export interface CreatedLicense {
  id: number;
  key: string;
  expiresAt: Date;
}

function normalizeIdentity(identity: string): string {
  return identity.trim().toLowerCase();
}

export class LicenseAdminService {
  readonly #deps: LicenseAdminServiceDeps;

  constructor(deps: LicenseAdminServiceDeps) {
    this.#deps = deps;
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
      });
      if (!inserted) throw new AppError(ErrorCode.LICENSE_IDENTITY_TAKEN);
      await this.#audit(tx, inserted.id, 'admin_create');
      return inserted;
    });
    return { id: license.id, key, expiresAt: license.expiresAt };
  }

  async extend(id: number, months: number): Promise<LicenseRow> {
    return this.#changeLicense(id, 'admin_extend', async (tx, license) => {
      const expiresAt = addMonths(laterOf(license.expiresAt, this.#deps.now()), months);
      await this.#deps.repo.updateExpiry(tx, id, expiresAt);
      return { ...license, expiresAt };
    });
  }

  async revoke(id: number): Promise<LicenseRow> {
    return this.#changeLicense(id, 'admin_revoke', async (tx, license) => {
      await this.#deps.repo.updateStatus(tx, id, 'revoked');
      return { ...license, status: 'revoked' };
    });
  }

  async resetDevice(id: number): Promise<boolean> {
    return this.#changeLicense(id, 'admin_reset_device', (tx) =>
      this.#deps.repo.deleteActivation(tx, id),
    );
  }

  async list(): Promise<LicenseWithActivation[]> {
    return this.#deps.repo.listWithActivation(this.#deps.db);
  }

  async findByIdentity(identity: string): Promise<LicenseWithActivation[]> {
    return this.#deps.repo.listWithActivation(this.#deps.db, normalizeIdentity(identity));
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
    });
  }
}
