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
  it('create trả key đúng định dạng đúng một lần và lưu hint', async () => {
    const created = await ctx.adminService.create({ expiresAt: daysFromNow(30), note: 'Shop A' });
    expect(isLicenseKeyFormat(created.key)).toBe(true);

    const [license] = await ctx.adminService.list();
    expect(license?.keyHint).toBe(created.key.slice(-4));
    expect(license?.note).toBe('Shop A');
    expect(license?.activation).toBeNull();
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
    expect(license?.activation).toMatchObject({ deviceHash: deviceA, deviceName: 'PC-A' });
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
