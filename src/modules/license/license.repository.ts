import { eq, sql } from 'drizzle-orm';
import type { Queryable } from '#db/client';
import { activations, auditLog, licenses, type LicenseStatus } from '#db/schema';

export type LicenseRow = typeof licenses.$inferSelect;
export type ActivationRow = typeof activations.$inferSelect;
export type NewLicense = Pick<LicenseRow, 'keyHash' | 'keyHint' | 'expiresAt' | 'note'>;
export type AuditEntry = Omit<typeof auditLog.$inferSelect, 'id' | 'createdAt'>;

export interface LicenseWithActivation extends LicenseRow {
  activation: Pick<ActivationRow, 'deviceHash' | 'deviceName' | 'lastSeenAt'> | null;
}

export const licenseRepository = {
  async findByKeyHash(
    db: Queryable,
    keyHash: string,
    options: { forUpdate: boolean },
  ): Promise<LicenseRow | null> {
    const query = db.select().from(licenses).where(eq(licenses.keyHash, keyHash));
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

  async insertLicense(db: Queryable, license: NewLicense): Promise<LicenseRow> {
    const [inserted] = await db.insert(licenses).values(license).returning();
    if (!inserted) throw new Error('INSERT licenses không trả về dòng nào');
    return inserted;
  },

  async updateExpiry(db: Queryable, id: number, expiresAt: Date): Promise<void> {
    await db.update(licenses).set({ expiresAt }).where(eq(licenses.id, id));
  },

  async updateStatus(db: Queryable, id: number, status: LicenseStatus): Promise<void> {
    await db.update(licenses).set({ status }).where(eq(licenses.id, id));
  },

  async listWithActivation(db: Queryable): Promise<LicenseWithActivation[]> {
    const rows = await db
      .select({
        license: licenses,
        activation: {
          deviceHash: activations.deviceHash,
          deviceName: activations.deviceName,
          lastSeenAt: activations.lastSeenAt,
        },
      })
      .from(licenses)
      .leftJoin(activations, eq(activations.licenseId, licenses.id))
      .orderBy(licenses.id);
    return rows.map(({ license, activation }) => ({ ...license, activation }));
  },

  async findActivation(db: Queryable, licenseId: number): Promise<ActivationRow | null> {
    const rows = await db.select().from(activations).where(eq(activations.licenseId, licenseId));
    return rows[0] ?? null;
  },

  async insertActivationIfAbsent(
    db: Queryable,
    licenseId: number,
    deviceHash: string,
    deviceName: string,
  ): Promise<boolean> {
    const inserted = await db
      .insert(activations)
      .values({ licenseId, deviceHash, deviceName })
      .onConflictDoNothing({ target: activations.licenseId })
      .returning({ licenseId: activations.licenseId });
    return inserted.length === 1;
  },

  async touchActivation(db: Queryable, licenseId: number): Promise<void> {
    await db
      .update(activations)
      .set({ lastSeenAt: sql`now()` })
      .where(eq(activations.licenseId, licenseId));
  },

  async deleteActivation(db: Queryable, licenseId: number): Promise<boolean> {
    const deleted = await db
      .delete(activations)
      .where(eq(activations.licenseId, licenseId))
      .returning({ licenseId: activations.licenseId });
    return deleted.length === 1;
  },

  async insertAudit(db: Queryable, entry: AuditEntry): Promise<void> {
    await db.insert(auditLog).values(entry);
  },
};

export type LicenseRepository = typeof licenseRepository;
