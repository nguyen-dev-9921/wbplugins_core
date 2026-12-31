import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ErrorCode, type ApiErrorBody } from '#errors/error-codes';
import { LICENSE_API_PATHS, type LicenseGrantResponse } from '#modules/license/license.types';
import { createTestContext, daysFromNow, deviceA, deviceB, type TestContext } from './helpers';

let ctx: TestContext;
let app: FastifyInstance;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
  app = await ctx.buildTestApp();
});
afterEach(async () => {
  await app.close();
});

function post(url: string, payload: unknown) {
  return app.inject({ method: 'POST', url, payload: payload as object });
}

function errorCodeOf(body: string): number {
  return (JSON.parse(body) as ApiErrorBody).error.code;
}

async function createKey(expiresAt = daysFromNow(30)): Promise<string> {
  return (await ctx.adminService.create({ expiresAt, note: null })).key;
}

describe('POST /v1/license/activate', () => {
  it('bỏ ký tự điều khiển, lưu nguyên dấu nháy và câu kiểu SQL như chữ thường', async () => {
    const response = await post(LICENSE_API_PATHS.activate, {
      key: await createKey(),
      deviceHash: deviceA,
      deviceName: "PC\u0000'; DROP TABLE licenses; --",
    });
    expect(response.statusCode).toBe(200);
    const { rows } = await ctx.pool.query<{ device_name: string }>(
      'SELECT device_name FROM activations',
    );
    expect(rows).toEqual([{ device_name: "PC'; DROP TABLE licenses; --" }]);
  });

  it('200 trả token và ngày hết hạn', async () => {
    const expiresAt = daysFromNow(30);
    const key = await createKey(expiresAt);
    const response = await post(LICENSE_API_PATHS.activate, {
      key,
      deviceHash: deviceA,
      deviceName: 'PC',
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<LicenseGrantResponse>();
    expect(body.token.split('.')).toHaveLength(3);
    expect(body.expiresAt).toBe(expiresAt.toISOString());
  });

  it.each([
    ['key sai', 'WBP-0000-0000-0000-0000', 401, ErrorCode.LICENSE_INVALID],
    ['key rác', 'không phải key', 401, ErrorCode.LICENSE_INVALID],
  ])('%s → %i / %i', async (_label, key, status, code) => {
    const response = await post(LICENSE_API_PATHS.activate, {
      key,
      deviceHash: deviceA,
      deviceName: 'PC',
    });
    expect(response.statusCode).toBe(status);
    expect(errorCodeOf(response.body)).toBe(code);
  });

  it('key hết hạn → 403 / 1002', async () => {
    const key = await createKey(daysFromNow(-1));
    const response = await post(LICENSE_API_PATHS.activate, {
      key,
      deviceHash: deviceA,
      deviceName: 'PC',
    });
    expect(response.statusCode).toBe(403);
    expect(errorCodeOf(response.body)).toBe(ErrorCode.LICENSE_EXPIRED);
  });

  it('máy khác → 409 / 1004', async () => {
    const key = await createKey();
    await post(LICENSE_API_PATHS.activate, { key, deviceHash: deviceA, deviceName: 'A' });
    const response = await post(LICENSE_API_PATHS.activate, {
      key,
      deviceHash: deviceB,
      deviceName: 'B',
    });
    expect(response.statusCode).toBe(409);
    expect(errorCodeOf(response.body)).toBe(ErrorCode.LICENSE_OTHER_DEVICE);
  });

  it('thiếu trường hoặc mã máy sai định dạng → 400 / 8001', async () => {
    const missing = await post(LICENSE_API_PATHS.activate, { key: 'x' });
    expect(missing.statusCode).toBe(400);
    expect(errorCodeOf(missing.body)).toBe(ErrorCode.REQUEST_INVALID);

    const badHash = await post(LICENSE_API_PATHS.activate, {
      key: 'x',
      deviceHash: 'not-a-hash',
      deviceName: 'PC',
    });
    expect(errorCodeOf(badHash.body)).toBe(ErrorCode.REQUEST_INVALID);
  });

  it('JSON hỏng → 400 / 8001', async () => {
    const response = await app.inject({
      method: 'POST',
      url: LICENSE_API_PATHS.activate,
      headers: { 'content-type': 'application/json' },
      payload: '{không phải json',
    });
    expect(response.statusCode).toBe(400);
    expect(errorCodeOf(response.body)).toBe(ErrorCode.REQUEST_INVALID);
  });
});

describe('POST /v1/license/validate và /deactivate', () => {
  it('validate 200, deactivate 204, rồi máy B kích hoạt được', async () => {
    const key = await createKey();
    await post(LICENSE_API_PATHS.activate, { key, deviceHash: deviceA, deviceName: 'A' });

    const validated = await post(LICENSE_API_PATHS.validate, { key, deviceHash: deviceA });
    expect(validated.statusCode).toBe(200);

    const deactivated = await post(LICENSE_API_PATHS.deactivate, { key, deviceHash: deviceA });
    expect(deactivated.statusCode).toBe(204);

    const activatedB = await post(LICENSE_API_PATHS.activate, {
      key,
      deviceHash: deviceB,
      deviceName: 'B',
    });
    expect(activatedB.statusCode).toBe(200);
  });
});

describe('chung', () => {
  it('route không tồn tại → 404 / 8002', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/khong-co' });
    expect(response.statusCode).toBe(404);
    expect(errorCodeOf(response.body)).toBe(ErrorCode.ROUTE_NOT_FOUND);
  });

  it('/health trả ok khi DB chạy', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('vượt giới hạn request → 429 / 9001', async () => {
    const limitedApp = await ctx.buildTestApp({ rateLimitMax: 3 });
    try {
      const payload = { key: 'x', deviceHash: deviceA };
      for (let i = 0; i < 3; i++) {
        await limitedApp.inject({ method: 'POST', url: LICENSE_API_PATHS.validate, payload });
      }
      const response = await limitedApp.inject({
        method: 'POST',
        url: LICENSE_API_PATHS.validate,
        payload,
      });
      expect(response.statusCode).toBe(429);
      expect(errorCodeOf(response.body)).toBe(ErrorCode.RATE_LIMITED);
    } finally {
      await limitedApp.close();
    }
  });
});
