import { pino } from 'pino';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReportServerFailure } from '#http/error-handler';
import { LICENSE_API_PATHS } from '#modules/license/license.types';
import { toSafeError } from '#logging/safe-error';
import { createTestContext, deviceA } from './helpers';

const context = await createTestContext();

beforeEach(() => context.reset());
afterAll(() => context.close());

async function validate(key: string) {
  const lines: string[] = [];
  const logger = pino(
    { serializers: { err: toSafeError } },
    { write: (line: string) => void lines.push(line) },
  );
  const reportServerFailure = vi.fn<ReportServerFailure>();
  const app = await context.buildTestApp({ logger, reportServerFailure });
  const response = await app.inject({
    method: 'POST',
    url: LICENSE_API_PATHS.validate,
    payload: { key, deviceHash: deviceA },
  });
  await app.close();
  return { response, log: lines.join(''), reportServerFailure };
}

describe('server failures', () => {
  it('reports a broken database without writing the key to the log', async () => {
    const { key } = await context.adminService.create({ expiresAt: new Date(), note: null });
    await context.pool.query('ALTER TABLE licenses RENAME TO licenses_off');
    try {
      const { response, log, reportServerFailure } = await validate(key);

      expect(response.statusCode).toBe(500);
      expect(log).toContain('Failed query');
      expect(log).not.toContain(key);
      expect(reportServerFailure).toHaveBeenCalledWith(
        expect.objectContaining({ where: `POST ${LICENSE_API_PATHS.validate}`, status: 500 }),
      );
    } finally {
      await context.pool.query('ALTER TABLE licenses_off RENAME TO licenses');
    }
  });

  it('stays quiet for a wrong key', async () => {
    const { response, reportServerFailure } = await validate('WBP-0000-0000-0000-0000');

    expect(response.statusCode).toBe(401);
    expect(reportServerFailure).not.toHaveBeenCalled();
  });
});
