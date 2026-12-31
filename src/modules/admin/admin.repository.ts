import { eq, lt, lte, sql } from 'drizzle-orm';
import type { Queryable } from '#db/client';
import { adminLoginAttempts, adminSessions, admins } from '#db/schema';

export type AdminRow = typeof admins.$inferSelect;

export const adminRepository = {
  async findByEmail(db: Queryable, email: string): Promise<AdminRow | null> {
    const rows = await db.select().from(admins).where(eq(admins.email, email));
    return rows[0] ?? null;
  },

  async list(db: Queryable): Promise<AdminRow[]> {
    return db.select().from(admins).orderBy(admins.id);
  },

  async insertIfEmailFree(db: Queryable, email: string, passwordHash: string): Promise<boolean> {
    const rows = await db
      .insert(admins)
      .values({ email, passwordHash })
      .onConflictDoNothing({ target: admins.email })
      .returning({ id: admins.id });
    return rows.length > 0;
  },

  async updatePassword(db: Queryable, id: number, passwordHash: string): Promise<void> {
    await db.update(admins).set({ passwordHash }).where(eq(admins.id, id));
  },

  async reserveAttempt(
    db: Queryable,
    ip: string,
    { maxAttempts, expiresAt }: { maxAttempts: number; expiresAt: Date },
  ): Promise<number | null> {
    const [row] = await db
      .insert(adminLoginAttempts)
      .values({ ip, attempts: 1, expiresAt })
      .onConflictDoUpdate({
        target: adminLoginAttempts.ip,
        set: { attempts: sql`${adminLoginAttempts.attempts} + 1`, expiresAt },
        setWhere: lt(adminLoginAttempts.attempts, maxAttempts),
      })
      .returning({ attempts: adminLoginAttempts.attempts });
    return row?.attempts ?? null;
  },

  async deleteExpiredAttempts(db: Queryable, now: Date): Promise<void> {
    await db.delete(adminLoginAttempts).where(lte(adminLoginAttempts.expiresAt, now));
  },

  async clearAttempts(db: Queryable, ip: string): Promise<void> {
    await db.delete(adminLoginAttempts).where(eq(adminLoginAttempts.ip, ip));
  },

  async clearAllAttempts(db: Queryable): Promise<void> {
    await db.delete(adminLoginAttempts);
  },

  async insertSession(
    db: Queryable,
    session: { tokenHash: string; adminId: number; expiresAt: Date },
  ): Promise<void> {
    await db.insert(adminSessions).values(session);
  },

  async findSession(db: Queryable, tokenHash: string) {
    const rows = await db
      .select({ adminId: admins.id, email: admins.email, expiresAt: adminSessions.expiresAt })
      .from(adminSessions)
      .innerJoin(admins, eq(admins.id, adminSessions.adminId))
      .where(eq(adminSessions.tokenHash, tokenHash));
    return rows[0] ?? null;
  },

  async deleteSession(db: Queryable, tokenHash: string): Promise<void> {
    await db.delete(adminSessions).where(eq(adminSessions.tokenHash, tokenHash));
  },

  async deleteSessionsOf(db: Queryable, adminId: number): Promise<void> {
    await db.delete(adminSessions).where(eq(adminSessions.adminId, adminId));
  },

  async deleteExpiredSessions(db: Queryable, now: Date): Promise<void> {
    await db.delete(adminSessions).where(lt(adminSessions.expiresAt, now));
  },
};

export type AdminRepository = typeof adminRepository;
