import { and, desc, eq, max, sql } from 'drizzle-orm';
import type { Queryable } from '#db/client';
import { activations, admins, auditLog, licenses, type LicenseStatus } from '#db/schema';

export type LicenseRow = typeof licenses.$inferSelect;
export type ActivationRow = typeof activations.$inferSelect;
export type NewLicense = Pick<
  LicenseRow,
  'key' | 'identity' | 'expiresAt' | 'note' | 'maxDevices' | 'maxShops'
>;
export type LicenseLimits = Pick<LicenseRow, 'maxDevices' | 'maxShops'>;
export type AuditEntry = Omit<typeof auditLog.$inferSelect, 'id' | 'createdAt' | 'adminId'> & {
  adminId?: number | null;
};
export type LicenseDetails = Pick<LicenseRow, 'identity' | 'note' | 'maxDevices' | 'maxShops'>;
export interface AuditRecord {
  action: (typeof auditLog.$inferSelect)['action'];
  errorCode: number | null;
  adminEmail: string | null;
  createdAt: Date;
}

const UNIQUE_VIOLATION = '23505';

function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if ('code' in error && error.code === UNIQUE_VIOLATION) return true;
  return isUniqueViolation(error.cause);
}

function deviceOf(licenseId: number, deviceHash: string) {
  return and(eq(activations.licenseId, licenseId), eq(activations.deviceHash, deviceHash));
}

export const licenseRepository = {
  async findByKey(
    db: Queryable,
    key: string,
    options: { forUpdate: boolean },
  ): Promise<LicenseRow | null> {
    const query = db.select().from(licenses).where(eq(licenses.key, key));
    const rows = options.forUpdate ? await query.for('update') : await query;
    return rows[0] ?? null;
  },

  async findById(
    db: Queryable,
    id: number,
    options: { forUpdate: boolean },
  ): Promise<LicenseRow | null> {
    const query = db.select().from(licenses).where(eq(licenses.id, id));
    const rows = options.forUpdate ? await query.for('update') : await query;
    return rows[0] ?? null;
  },

  async insertLicenseIfIdentityFree(
    db: Queryable,
    license: NewLicense,
  ): Promise<LicenseRow | null> {
    const [inserted] = await db
      .insert(licenses)
      .values(license)
      .onConflictDoNothing({ target: licenses.identity })
      .returning();
    return inserted ?? null;
  },

  async updateExpiry(db: Queryable, id: number, expiresAt: Date): Promise<void> {
    await db.update(licenses).set({ expiresAt }).where(eq(licenses.id, id));
  },

  async updateStatus(db: Queryable, id: number, status: LicenseStatus): Promise<void> {
    await db.update(licenses).set({ status }).where(eq(licenses.id, id));
  },

  async updateLimits(db: Queryable, id: number, limits: LicenseLimits): Promise<void> {
    await db.update(licenses).set(limits).where(eq(licenses.id, id));
  },

  async updateDetailsIfIdentityFree(
    db: Queryable,
    id: number,
    details: LicenseDetails,
  ): Promise<boolean> {
    try {
      await db.update(licenses).set(details).where(eq(licenses.id, id));
      return true;
    } catch (error) {
      if (isUniqueViolation(error)) return false;
      throw error;
    }
  },

  async listAudit(db: Queryable, licenseId: number, limit: number): Promise<AuditRecord[]> {
    return db
      .select({
        action: auditLog.action,
        errorCode: auditLog.errorCode,
        adminEmail: admins.email,
        createdAt: auditLog.createdAt,
      })
      .from(auditLog)
      .leftJoin(admins, eq(admins.id, auditLog.adminId))
      .where(eq(auditLog.licenseId, licenseId))
      .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
      .limit(limit);
  },

  async list(db: Queryable, identity?: string): Promise<LicenseRow[]> {
    return db
      .select()
      .from(licenses)
      .where(identity === undefined ? undefined : eq(licenses.identity, identity))
      .orderBy(licenses.id);
  },

  async findActivation(
    db: Queryable,
    licenseId: number,
    deviceHash: string,
  ): Promise<ActivationRow | null> {
    const rows = await db.select().from(activations).where(deviceOf(licenseId, deviceHash));
    return rows[0] ?? null;
  },

  async listActivations(db: Queryable, licenseId: number): Promise<ActivationRow[]> {
    return db
      .select()
      .from(activations)
      .where(eq(activations.licenseId, licenseId))
      .orderBy(activations.activatedAt);
  },

  async countActivations(db: Queryable, licenseId: number): Promise<number> {
    return db.$count(activations, eq(activations.licenseId, licenseId));
  },

  async lastSeen(db: Queryable, licenseId: number): Promise<Date | null> {
    const rows = await db
      .select({ at: max(activations.lastSeenAt) })
      .from(activations)
      .where(eq(activations.licenseId, licenseId));
    return rows[0]?.at ?? null;
  },

  async insertActivation(
    db: Queryable,
    activation: Pick<ActivationRow, 'licenseId' | 'deviceHash' | 'deviceName'>,
  ): Promise<void> {
    await db.insert(activations).values(activation);
  },

  async touchActivation(db: Queryable, licenseId: number, deviceHash: string): Promise<void> {
    await db
      .update(activations)
      .set({ lastSeenAt: sql`now()` })
      .where(deviceOf(licenseId, deviceHash));
  },

  async deleteActivation(db: Queryable, licenseId: number, deviceHash: string): Promise<void> {
    await db.delete(activations).where(deviceOf(licenseId, deviceHash));
  },

  async insertAudit(db: Queryable, entry: AuditEntry): Promise<void> {
    await db.insert(auditLog).values(entry);
  },
};

export type LicenseRepository = typeof licenseRepository;
