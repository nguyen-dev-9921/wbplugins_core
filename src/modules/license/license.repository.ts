import { and, eq, sql } from 'drizzle-orm';
import type { Queryable } from '#db/client';
import { activations, auditLog, licenses, type LicenseStatus } from '#db/schema';

export type LicenseRow = typeof licenses.$inferSelect;
export type ActivationRow = typeof activations.$inferSelect;
export type NewLicense = Pick<
  LicenseRow,
  'key' | 'identity' | 'expiresAt' | 'note' | 'maxDevices' | 'maxShops'
>;
export type LicenseLimits = Pick<LicenseRow, 'maxDevices' | 'maxShops'>;
export type AuditEntry = Omit<typeof auditLog.$inferSelect, 'id' | 'createdAt'>;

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
