import { importSPKI, jwtVerify } from 'jose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ErrorCode } from '#errors/error-codes';
import { TOKEN_ALGORITHM, TOKEN_AUDIENCE, TOKEN_ISSUER } from '#modules/license/license.types';
import { AppError } from '#errors/app-error';
import { createTestContext, daysFromNow, deviceA, deviceB, type TestContext } from './helpers';

let ctx: TestContext;
const meta = { ip: '127.0.0.1' };

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
});

async function createKey(expiresAt = daysFromNow(30)): Promise<string> {
  return (await ctx.adminService.create({ expiresAt, note: null })).key;
}

function activate(key: string, deviceHash: string) {
  return ctx.licenseService.activate({ key, deviceHash, deviceName: 'PC' }, meta);
}

async function expectErrorCode(promise: Promise<unknown>, code: ErrorCode): Promise<void> {
  const error: unknown = await promise.then(
    () => null,
    (rejection: unknown) => rejection,
  );
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

describe('activate', () => {
  it('máy A kích hoạt được, kích hoạt lại vẫn được, máy B bị từ chối', async () => {
    const key = await createKey();
    const first = await activate(key, deviceA);
    const again = await activate(key, deviceA);
    expect(first.token).not.toBe('');
    expect(again.token).not.toBe('');
    await expectErrorCode(activate(key, deviceB), ErrorCode.LICENSE_OTHER_DEVICE);
  });

  it('hai máy kích hoạt cùng lúc: đúng một máy thành công', async () => {
    const key = await createKey();
    const results = await Promise.allSettled([activate(key, deviceA), activate(key, deviceB)]);
    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0]?.reason as AppError).code).toBe(ErrorCode.LICENSE_OTHER_DEVICE);
  });

  it('key sai → 1001', async () => {
    await expectErrorCode(activate('WBP-0000-0000-0000-0000', deviceA), ErrorCode.LICENSE_INVALID);
  });

  it('key hết hạn → 1002', async () => {
    const key = await createKey(daysFromNow(-1));
    await expectErrorCode(activate(key, deviceA), ErrorCode.LICENSE_EXPIRED);
  });

  it('key bị khóa → 1003', async () => {
    const created = await ctx.adminService.create({ expiresAt: daysFromNow(30), note: null });
    await ctx.adminService.revoke(created.id);
    await expectErrorCode(activate(created.key, deviceA), ErrorCode.LICENSE_REVOKED);
  });

  it('ghi audit cả lần thành công lẫn lần bị từ chối', async () => {
    const key = await createKey();
    await activate(key, deviceA);
    await activate(key, deviceB).catch(() => undefined);
    const { rows } = await ctx.pool.query<{ error_code: number | null }>(
      "SELECT error_code FROM audit_log WHERE action = 'activate' ORDER BY id",
    );
    expect(rows.map((row) => row.error_code)).toEqual([null, ErrorCode.LICENSE_OTHER_DEVICE]);
  });

  it('không ghi audit khi key không tồn tại', async () => {
    await expectErrorCode(activate('WBP-0000-0000-0000-0000', deviceA), ErrorCode.LICENSE_INVALID);
    const { rows } = await ctx.pool.query('SELECT id FROM audit_log');
    expect(rows).toEqual([]);
  });
});

describe('validate', () => {
  it('cấp token có chữ ký đúng, đúng máy, đúng hạn license', async () => {
    const expiresAt = daysFromNow(30);
    const key = await createKey(expiresAt);
    await activate(key, deviceA);

    const grant = await ctx.licenseService.validate({ key, deviceHash: deviceA });
    const publicKey = await importSPKI(ctx.publicKeyPem, TOKEN_ALGORITHM);
    const { payload } = await jwtVerify(grant.token, publicKey, {
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    });

    expect(payload.dev).toBe(deviceA);
    expect(payload.lexp).toBe(Math.floor(expiresAt.getTime() / 1000));
    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(600);
  });

  it('token bị sửa thì không qua được kiểm tra chữ ký', async () => {
    const key = await createKey();
    const { token } = await activate(key, deviceA);
    const [header, payload, signature] = token.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({
        ...JSON.parse(Buffer.from(payload ?? '', 'base64url').toString()),
        dev: deviceB,
      }),
    ).toString('base64url');
    const publicKey = await importSPKI(ctx.publicKeyPem, TOKEN_ALGORITHM);

    await expect(
      jwtVerify(`${header ?? ''}.${tamperedPayload}.${signature ?? ''}`, publicKey),
    ).rejects.toThrow();
  });

  it('máy khác → 1004', async () => {
    const key = await createKey();
    await activate(key, deviceA);
    await expectErrorCode(
      ctx.licenseService.validate({ key, deviceHash: deviceB }),
      ErrorCode.LICENSE_OTHER_DEVICE,
    );
  });

  it('sau khi admin reset máy → 1005 cho máy cũ', async () => {
    const created = await ctx.adminService.create({ expiresAt: daysFromNow(30), note: null });
    await activate(created.key, deviceA);
    await ctx.adminService.resetDevice(created.id);
    await expectErrorCode(
      ctx.licenseService.validate({ key: created.key, deviceHash: deviceA }),
      ErrorCode.LICENSE_NOT_ACTIVATED,
    );
  });

  it('key bị khóa khi đang dùng → 1003', async () => {
    const created = await ctx.adminService.create({ expiresAt: daysFromNow(30), note: null });
    await activate(created.key, deviceA);
    await ctx.adminService.revoke(created.id);
    await expectErrorCode(
      ctx.licenseService.validate({ key: created.key, deviceHash: deviceA }),
      ErrorCode.LICENSE_REVOKED,
    );
  });
});

describe('deactivate và reset máy', () => {
  it('máy A hủy kích hoạt thì máy B kích hoạt được', async () => {
    const key = await createKey();
    await activate(key, deviceA);
    await ctx.licenseService.deactivate({ key, deviceHash: deviceA }, meta);
    await expect(activate(key, deviceB)).resolves.toBeDefined();
  });

  it('máy B không gỡ được key đang gắn máy A', async () => {
    const key = await createKey();
    await activate(key, deviceA);
    await expectErrorCode(
      ctx.licenseService.deactivate({ key, deviceHash: deviceB }, meta),
      ErrorCode.LICENSE_OTHER_DEVICE,
    );
  });

  it('admin reset máy thì máy B kích hoạt được', async () => {
    const created = await ctx.adminService.create({ expiresAt: daysFromNow(30), note: null });
    await activate(created.key, deviceA);
    expect(await ctx.adminService.resetDevice(created.id)).toBe(true);
    await expect(activate(created.key, deviceB)).resolves.toBeDefined();
  });
});

describe('lưu trữ', () => {
  it('key không lọt vào bảng máy và nhật ký', async () => {
    const key = await createKey();
    await activate(key, deviceA);
    const { rows } = await ctx.pool.query<{ dump: string }>(
      `SELECT concat_ws('|',
         (SELECT string_agg(a::text, '|') FROM activations a),
         (SELECT string_agg(g::text, '|') FROM audit_log g)) AS dump`,
    );
    const dump = rows[0]?.dump ?? '';
    expect(dump).not.toContain(key);
    expect(dump).not.toContain(key.replaceAll('-', ''));
  });
});
