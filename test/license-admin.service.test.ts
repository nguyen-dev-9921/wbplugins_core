import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ErrorCode } from '#errors/error-codes';
import { isLicenseKeyFormat } from '#modules/license/license-key';
import { AppError } from '#errors/app-error';
import { addMonths } from '#lib/dates';
import { createTestContext, daysFromNow, deviceA, type TestContext } from './helpers';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
});

describe('LicenseAdminService', () => {
  it('create lưu key đúng định dạng', async () => {
    const created = await ctx.adminService.create({ expiresAt: daysFromNow(30), note: 'Shop A' });
    expect(isLicenseKeyFormat(created.key)).toBe(true);

    const [license] = await ctx.adminService.list();
    expect(license?.key).toBe(created.key);
    expect(license?.identity).toBeNull();
    expect(license?.note).toBe('Shop A');
    expect(license).toMatchObject({ maxDevices: 1, maxShops: 1, usedDevices: 0, usedShops: 0 });
  });

  it('findByIdentity tìm đúng key, không phân biệt hoa thường', async () => {
    const expiresAt = daysFromNow(30);
    const mine = await ctx.adminService.create({ expiresAt, note: null, identity: 'Shop_A' });
    await ctx.adminService.create({ expiresAt, note: null, identity: 'other@example.com' });

    const found = await ctx.adminService.findByIdentity(' shop_a ');
    expect(found.map((license) => license.key)).toEqual([mine.key]);
  });

  it('identity đã dùng → 1006 và không tạo thêm key', async () => {
    const expiresAt = daysFromNow(30);
    await ctx.adminService.create({ expiresAt, note: null, identity: 'shop_a' });

    await expect(
      ctx.adminService.create({ expiresAt, note: null, identity: 'SHOP_A' }),
    ).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof AppError && error.code === ErrorCode.LICENSE_IDENTITY_TAKEN,
    );
    expect(await ctx.adminService.list()).toHaveLength(1);
  });

  it('nhiều key không có identity vẫn tạo được', async () => {
    const expiresAt = daysFromNow(30);
    await ctx.adminService.create({ expiresAt, note: null });
    await ctx.adminService.create({ expiresAt, note: null });
    expect(await ctx.adminService.list()).toHaveLength(2);
  });

  it('extend cộng từ ngày hết hạn hiện tại nếu key còn hạn', async () => {
    const expiresAt = daysFromNow(10);
    const created = await ctx.adminService.create({ expiresAt, note: null });
    const extended = await ctx.adminService.extend(created.id, 1);
    expect(extended.expiresAt).toEqual(addMonths(expiresAt, 1));
  });

  it('extend cộng từ hôm nay nếu key đã hết hạn', async () => {
    const created = await ctx.adminService.create({ expiresAt: daysFromNow(-100), note: null });
    const before = new Date();
    const extended = await ctx.adminService.extend(created.id, 1);
    expect(extended.expiresAt.getTime()).toBeGreaterThanOrEqual(addMonths(before, 1).getTime());
  });

  it('list cho thấy máy đang gắn', async () => {
    const created = await ctx.adminService.create({ expiresAt: daysFromNow(30), note: null });
    await ctx.licenseService.activate(
      { key: created.key, deviceHash: deviceA, deviceName: 'PC-A' },
      { ip: null },
    );
    const [license] = await ctx.adminService.list();
    expect(license?.usedDevices).toBe(1);
    const devices = await ctx.adminService.devices(created.id);
    expect(devices).toMatchObject([{ deviceHash: deviceA, deviceName: 'PC-A', shopCount: 0 }]);
  });

  it('thao tác với id không tồn tại → 1001', async () => {
    await expect(ctx.adminService.revoke(999)).rejects.toSatisfy(
      (error: unknown) => error instanceof AppError && error.code === ErrorCode.LICENSE_INVALID,
    );
  });

  it('resetDevice trả false khi key chưa gắn máy', async () => {
    const created = await ctx.adminService.create({ expiresAt: daysFromNow(30), note: null });
    expect(await ctx.adminService.resetDevice(created.id)).toBe(false);
  });
});
