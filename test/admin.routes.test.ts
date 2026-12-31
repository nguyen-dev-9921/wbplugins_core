import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { ErrorCode } from '#errors/error-codes';
import { MAX_FAILED_ATTEMPTS } from '#modules/admin/admin-auth.service';
import { ADMIN_API_PATHS, ADMIN_REQUEST_HEADER } from '#modules/admin/admin.types';
import { createTestContext, deviceA } from './helpers';

const context = await createTestContext();
const account = { email: 'quantri@example.com', password: 'mat-khau-du-dai' };
const newLicense = { identity: 'Khach A', months: 3, maxDevices: 2, maxShops: 5, note: '' };
const writeHeaders = { [ADMIN_REQUEST_HEADER]: '1' };
const home = '203.0.113.1';
const stranger = '203.0.113.2';

const signInFrom = (ip: string, password: string, email = account.email) =>
  context.adminAuth.login(email, password, ip);
const failures = async (ip: string, times: number, email = account.email) => {
  const codes: unknown[] = [];
  for (let attempt = 0; attempt < times; attempt += 1) {
    await signInFrom(ip, 'sai', email).catch((error: unknown) => {
      codes.push((error as { code: number }).code);
    });
  }
  return codes;
};

async function signIn() {
  const app = await context.buildTestApp();
  const response = await app.inject({
    method: 'POST',
    url: ADMIN_API_PATHS.login,
    headers: writeHeaders,
    payload: account,
  });
  const cookie = String(response.headers['set-cookie']);
  const headers = { ...writeHeaders, cookie: cookie.split(';')[0] ?? '' };
  return {
    cookie,
    get: (url: string) => app.inject({ method: 'GET', url, headers }),
    send: (url: string, payload?: object, method: 'POST' | 'PUT' = 'POST') =>
      app.inject({ method, url, headers, ...(payload ? { payload } : {}) }),
  };
}

const at = (path: string, id: number) => path.replace(':id', String(id));

beforeEach(async () => {
  await context.reset();
  context.callTelegram.mockReset().mockResolvedValue(true);
  await context.adminAuth.createAccount(account.email, account.password);
});
afterAll(() => context.close());

describe('admin login', () => {
  it('sets a locked-down session cookie', async () => {
    const { cookie, get } = await signIn();
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
    expect((await get(ADMIN_API_PATHS.me)).json()).toEqual({ email: account.email });
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    for (const email of [account.email, 'ai-do@example.com']) {
      await expect(signInFrom(home, 'sai', email)).rejects.toMatchObject({
        code: ErrorCode.ADMIN_LOGIN_FAILED,
      });
    }
  });

  it('blocks the address that keeps failing and nobody else', async () => {
    const codes = await failures(stranger, MAX_FAILED_ATTEMPTS);
    expect(codes.at(-2)).toBe(ErrorCode.ADMIN_LOGIN_FAILED);
    expect(codes.at(-1)).toBe(ErrorCode.ADMIN_LOCKED);
    await expect(signInFrom(stranger, account.password)).rejects.toMatchObject({
      code: ErrorCode.ADMIN_LOCKED,
    });
    await expect(signInFrom(home, account.password)).resolves.toMatchObject({
      email: account.email,
    });
  }, 30_000);

  it('answers the same way for an email that does not exist', async () => {
    expect(await failures(stranger, MAX_FAILED_ATTEMPTS, 'ai-do@example.com')).toEqual(
      await failures(home, MAX_FAILED_ATTEMPTS),
    );
  }, 30_000);

  it('checks no more passwords than the limit when guesses arrive together', async () => {
    const guesses = Array.from({ length: 20 }, () =>
      signInFrom(stranger, 'sai').catch((error: unknown) => (error as { code: number }).code),
    );
    const codes = await Promise.all(guesses);
    expect(codes.filter((code) => code === ErrorCode.ADMIN_LOGIN_FAILED)).toHaveLength(
      MAX_FAILED_ATTEMPTS - 1,
    );
  }, 30_000);

  it('lets the address try again after the block runs out', async () => {
    await failures(home, MAX_FAILED_ATTEMPTS);
    await context.pool.query(
      "UPDATE admin_login_attempts SET expires_at = now() - interval '1 second'",
    );
    await expect(signInFrom(home, account.password)).resolves.toMatchObject({
      email: account.email,
    });
  }, 30_000);

  it('limits login attempts from one address', async () => {
    const app = await context.buildTestApp();
    const request = {
      method: 'POST',
      url: ADMIN_API_PATHS.login,
      headers: writeHeaders,
      payload: { email: account.email, password: 'sai' },
    } as const;
    for (let sent = 0; sent < 5; sent += 1) await app.inject(request);
    expect((await app.inject(request)).statusCode).toBe(429);
  });

  it('ends the session on logout, on expiry and on password change', async () => {
    const first = await signIn();
    await first.send(ADMIN_API_PATHS.logout);
    expect((await first.get(ADMIN_API_PATHS.me)).statusCode).toBe(401);

    const second = await signIn();
    await context.pool.query("UPDATE admin_sessions SET expires_at = now() - interval '1 second'");
    expect((await second.get(ADMIN_API_PATHS.me)).statusCode).toBe(401);

    const third = await signIn();
    await context.adminAuth.changePassword(account.email, 'mot-mat-khau-khac');
    expect((await third.get(ADMIN_API_PATHS.me)).statusCode).toBe(401);
  });
});

describe('admin licenses', () => {
  it('refuses every route without a session', async () => {
    const app = await context.buildTestApp();
    for (const url of [
      ADMIN_API_PATHS.licenses,
      at(ADMIN_API_PATHS.license, 1),
      at(ADMIN_API_PATHS.key, 1),
    ]) {
      const response = await app.inject({ method: 'GET', url });
      expect(response.json()).toMatchObject({
        error: { code: ErrorCode.ADMIN_SESSION_INVALID },
      });
    }
    const response = await app.inject({
      method: 'POST',
      url: at(ADMIN_API_PATHS.revoke, 1),
      headers: writeHeaders,
    });
    expect(response.statusCode).toBe(401);
  });

  it('refuses a change that another site could have sent', async () => {
    const app = await context.buildTestApp();
    const session = await signInFrom(home, account.password);
    const response = await app.inject({
      method: 'POST',
      url: ADMIN_API_PATHS.logout,
      headers: { cookie: `mango_admin=${session.token}` },
    });
    expect(response.json()).toMatchObject({ error: { code: ErrorCode.REQUEST_INVALID } });
  });

  it('creates a key, hides it in the list and shows it on request', async () => {
    const { get, send } = await signIn();
    const created = (await send(ADMIN_API_PATHS.licenses, newLicense)).json<{
      id: number;
      key: string;
    }>();
    const list = (await get(ADMIN_API_PATHS.licenses)).body;
    expect(list).not.toContain(created.key);
    expect(JSON.parse(list)).toMatchObject([
      { identity: 'khach a', keyTail: created.key.slice(-4), note: null, maxShops: 5 },
    ]);
    expect((await get(at(ADMIN_API_PATHS.key, created.id))).json()).toEqual({ key: created.key });
    expect(context.callTelegram).toHaveBeenCalledWith('sendMessage', {
      chat_id: expect.any(String) as string,
      text: expect.stringMatching(
        /^🔑 Đã tạo key cho khach a, hết hạn \d{2}\/\d{2}\/\d{4}\nBởi quantri@example\.com$/,
      ) as string,
    });
  });

  it('announces extensions made on the admin page and on the command line', async () => {
    const { send } = await signIn();
    const created = await context.adminService.create({
      expiresAt: new Date('2027-01-15T00:00:00Z'),
      note: null,
      identity: 'khach b',
    });
    context.callTelegram.mockClear();
    await send(at(ADMIN_API_PATHS.extend, created.id), { months: 2 });
    await context.adminService.extend(created.id, 1);

    const texts = context.callTelegram.mock.calls.map(
      ([, body]) => (body as { text: string }).text,
    );
    expect(texts).toEqual([
      `⏳ Đã gia hạn key của khach b thêm 2 tháng, hết hạn 15/03/2027\nBởi ${account.email}`,
      '⏳ Đã gia hạn key của khach b thêm 1 tháng, hết hạn 15/04/2027\nBởi lệnh trên server',
    ]);
    expect(JSON.stringify(texts)).not.toContain(created.key);
  });

  it('records who extends, edits, resets and revokes', async () => {
    const { get, send } = await signIn();
    const { id, key } = (await send(ADMIN_API_PATHS.licenses, newLicense)).json<{
      id: number;
      key: string;
    }>();
    await context.licenseService.activate(
      { key, deviceHash: deviceA, deviceName: 'PC' },
      { ip: null },
    );
    await send(at(ADMIN_API_PATHS.extend, id), { months: 1 });
    await send(
      at(ADMIN_API_PATHS.license, id),
      { identity: 'Khach B', maxDevices: 3, maxShops: 7, note: 'Đổi tên' },
      'PUT',
    );
    await send(at(ADMIN_API_PATHS.resetDevice, id), { deviceHash: deviceA });
    await send(at(ADMIN_API_PATHS.revoke, id));

    const detail = (await get(at(ADMIN_API_PATHS.license, id))).json<{
      history: { action: string; adminEmail: string | null }[];
    }>();
    expect(detail).toMatchObject({
      license: {
        lastSeenAt: null,
        identity: 'khach b',
        maxDevices: 3,
        maxShops: 7,
        status: 'revoked',
      },
      devices: [],
    });
    expect(
      detail.history.filter((entry) => entry.adminEmail === account.email).map((e) => e.action),
    ).toEqual(['admin_revoke', 'admin_reset_device', 'admin_edit', 'admin_extend', 'admin_create']);
  });

  it('refuses an identity another key already has', async () => {
    const { send } = await signIn();
    await send(ADMIN_API_PATHS.licenses, newLicense);
    const { id } = (
      await send(ADMIN_API_PATHS.licenses, { ...newLicense, identity: 'khach c' })
    ).json<{ id: number }>();
    const response = await send(
      at(ADMIN_API_PATHS.license, id),
      { identity: 'KHACH A', maxDevices: 1, maxShops: 1, note: null },
      'PUT',
    );
    expect(response.json()).toMatchObject({ error: { code: ErrorCode.LICENSE_IDENTITY_TAKEN } });
  });
});
