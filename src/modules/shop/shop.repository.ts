import { and, countDistinct, eq } from 'drizzle-orm';
import type { Queryable } from '#db/client';
import { licenseShops } from '#db/schema';

export interface ShopSlot {
  licenseId: number;
  deviceHash: string;
  shopHash: string;
}

export const shopRepository = {
  async countUsed(db: Queryable, licenseId: number): Promise<number> {
    const [row] = await db
      .select({ used: countDistinct(licenseShops.shopHash) })
      .from(licenseShops)
      .where(eq(licenseShops.licenseId, licenseId));
    return row?.used ?? 0;
  },

  async isUsed(db: Queryable, licenseId: number, shopHash: string): Promise<boolean> {
    const holders = await db.$count(
      licenseShops,
      and(eq(licenseShops.licenseId, licenseId), eq(licenseShops.shopHash, shopHash)),
    );
    return holders > 0;
  },

  async listForDevice(db: Queryable, licenseId: number, deviceHash: string): Promise<string[]> {
    const rows = await db
      .select({ shopHash: licenseShops.shopHash })
      .from(licenseShops)
      .where(and(eq(licenseShops.licenseId, licenseId), eq(licenseShops.deviceHash, deviceHash)))
      .orderBy(licenseShops.createdAt);
    return rows.map((row) => row.shopHash);
  },

  async insertIfAbsent(db: Queryable, slot: ShopSlot): Promise<void> {
    await db.insert(licenseShops).values(slot).onConflictDoNothing();
  },

  async delete(db: Queryable, slot: ShopSlot): Promise<void> {
    await db
      .delete(licenseShops)
      .where(
        and(
          eq(licenseShops.licenseId, slot.licenseId),
          eq(licenseShops.deviceHash, slot.deviceHash),
          eq(licenseShops.shopHash, slot.shopHash),
        ),
      );
  },
};

export type ShopRepository = typeof shopRepository;
