import { decodeJwt } from 'jose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppError } from '#errors/app-error';
import { ErrorCode, type ApiErrorBody } from '#errors/error-codes';
import type { LicenseGrant } from '#modules/license/license.service';
import type { LicenseTokenClaims } from '#modules/license/license.types';
import { SHOP_API_PATHS } from '#modules/shop/shop.types';
import {
  createTestContext,
  daysFromNow,
  deviceA,
  deviceB,
  deviceC,
  fakeDeviceHash,
  type TestContext,
} from './helpers';

let ctx: TestContext;
const meta = { ip: null };
const shop1 = fakeDeviceHash('shop-1');
const shop2 = fakeDeviceHash('shop-2');
const shop3 = fakeDeviceHash('shop-3');

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
});

function createKey(maxDevices: number, maxShops: number) {
  return ctx.adminService.create({
    expiresAt: daysFromNow(30),
    note: null,
    maxDevices,
    maxShops,
  });
}

function activate(key: string, deviceHash: string) {
  return ctx.licenseService.activate({ key, deviceHash, deviceName: 'PC' }, meta);
}

function register(key: string, deviceHash: string, shopHash: string) {
  return ctx.shopService.register({ key, deviceHash, shopHash }, meta);
}

function release(key: string, deviceHash: string, shopHash: string) {
  return ctx.shopService.release({ key, deviceHash, shopHash }, meta);
}

function claimsOf(grant: LicenseGrant): LicenseTokenClaims {
  return decodeJwt<LicenseTokenClaims>(grant.token);
}

function codeOf(reason: unknown): number | null {
  return reason instanceof AppError ? reason.code : null;
}

describe('giới hạn thiết bị', () => {
  it('key 2 máy: A và B được, C nhận 1004', async () => {
    const { key } = await createKey(2, 1);
    await activate(key, deviceA);
    await activate(key, deviceB);
    await expect(activate(key, deviceC)).rejects.toSatisfy(
      (error: unknown) => codeOf(error) === ErrorCode.LICENSE_OTHER_DEVICE,
    );
  });

  it('ba máy gọi cùng lúc: đúng hai máy thắng', async () => {
    const { key } = await createKey(2, 1);
    const results = await Promise.allSettled(
      [deviceA, deviceB, deviceC].map((device) => activate(key, device)),
    );
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(2);
  });

  it('validate từ máy chưa gắn: còn chỗ thì 1005, hết chỗ thì 1004', async () => {
    const { key } = await createKey(2, 1);
    await activate(key, deviceA);
    const validate = () => ctx.licenseService.validate({ key, deviceHash: deviceC });
    await expect(validate()).rejects.toSatisfy(
      (error: unknown) => codeOf(error) === ErrorCode.LICENSE_NOT_ACTIVATED,
    );
    await activate(key, deviceB);
    await expect(validate()).rejects.toSatisfy(
      (error: unknown) => codeOf(error) === ErrorCode.LICENSE_OTHER_DEVICE,
    );
  });

  it('gỡ một máy theo mã máy: máy kia và suất của nó còn nguyên', async () => {
    const { id, key } = await createKey(2, 2);
    await activate(key, deviceA);
    await activate(key, deviceB);
    await register(key, deviceA, shop1);
    await register(key, deviceB, shop2);

    expect(await ctx.adminService.resetDevice(id, deviceA.slice(0, 12))).toBe(true);

    const devices = await ctx.adminService.devices(id);
    expect(devices.map((device) => device.deviceHash)).toEqual([deviceB]);
    const [license] = await ctx.adminService.list();
    expect(license?.usedShops).toBe(1);
  });
});

describe('giới hạn cửa hàng', () => {
  it('key 3 shop: shop thứ 4 nhận 2001, cùng shop ở máy thứ hai không tốn suất', async () => {
    const { key } = await createKey(2, 3);
    await activate(key, deviceA);
    await activate(key, deviceB);
    for (const shop of [shop1, shop2, shop3]) await register(key, deviceA, shop);

    const again = claimsOf(await register(key, deviceB, shop1));
    expect(again).toMatchObject({ maxShops: 3, usedShops: 3, shops: [shop1] });

    await expect(register(key, deviceB, fakeDeviceHash('shop-4'))).rejects.toSatisfy(
      (error: unknown) => codeOf(error) === ErrorCode.SHOP_LIMIT_REACHED,
    );
  });

  it('hai máy giành suất cuối: đúng một máy được', async () => {
    const { key } = await createKey(2, 1);
    await activate(key, deviceA);
    await activate(key, deviceB);
    const results = await Promise.allSettled([
      register(key, deviceA, shop1),
      register(key, deviceB, shop2),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  });

  it('suất chỉ trả lại khi không còn máy nào giữ shop', async () => {
    const { key } = await createKey(2, 1);
    await activate(key, deviceA);
    await activate(key, deviceB);
    await register(key, deviceA, shop1);
    await register(key, deviceB, shop1);

    expect(claimsOf(await release(key, deviceA, shop1)).usedShops).toBe(1);
    expect(claimsOf(await release(key, deviceB, shop1)).usedShops).toBe(0);
  });

  it('hủy kích hoạt thì suất của máy đó được trả lại', async () => {
    const { key } = await createKey(2, 1);
    await activate(key, deviceA);
    await register(key, deviceA, shop1);
    await ctx.licenseService.deactivate({ key, deviceHash: deviceA }, meta);
    await activate(key, deviceB);
    await expect(register(key, deviceB, shop2)).resolves.toBeDefined();
  });

  it('hạ giới hạn không gỡ suất đang có, chỉ chặn thêm', async () => {
    const { id, key } = await createKey(1, 2);
    await activate(key, deviceA);
    await register(key, deviceA, shop1);
    await register(key, deviceA, shop2);
    await ctx.adminService.setLimits(id, { maxShops: 1 });

    const grant = await ctx.licenseService.validate({ key, deviceHash: deviceA });
    expect(claimsOf(grant)).toMatchObject({ maxShops: 1, usedShops: 2, shops: [shop1, shop2] });
    await expect(register(key, deviceA, shop3)).rejects.toSatisfy(
      (error: unknown) => codeOf(error) === ErrorCode.SHOP_LIMIT_REACHED,
    );
  });

  it('API register: 200 và 409 / 2001', async () => {
    const { key } = await createKey(1, 1);
    await activate(key, deviceA);
    const app = await ctx.buildTestApp();
    try {
      const post = (shopHash: string) =>
        app.inject({
          method: 'POST',
          url: SHOP_API_PATHS.register,
          payload: { key, deviceHash: deviceA, shopHash },
        });
      expect((await post(shop1)).statusCode).toBe(200);
      const full = await post(shop2);
      expect(full.statusCode).toBe(409);
      expect(full.json<ApiErrorBody>().error.code).toBe(ErrorCode.SHOP_LIMIT_REACHED);
      expect((await post('not-a-hash')).statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });
});
