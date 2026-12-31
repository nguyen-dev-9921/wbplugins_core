import { describe, expect, it, vi } from 'vitest';
import { createFailureReporter, describeCustomer } from './failure-reporter';

const key = 'WBP-ABCD-EFGH-JKMN-PQRS';

describe('describeCustomer', () => {
  it('names the customer and shows only the end of the key', async () => {
    const find = () => Promise.resolve({ id: 7, identity: 'shop-a' });
    expect(await describeCustomer(key, find)).toBe('shop-a (key ···PQRS)');
  });

  it('falls back to the licence number, then to the key end alone', async () => {
    expect(await describeCustomer(key, () => Promise.resolve({ id: 7, identity: null }))).toBe(
      '#7 (key ···PQRS)',
    );
    expect(await describeCustomer(key, () => Promise.resolve(null))).toBe(
      'key ···PQRS, không có trong database',
    );
    expect(await describeCustomer(key, () => Promise.reject(new Error('down')))).toBe(
      'key ···PQRS, không tra được tên vì database lỗi',
    );
  });
});

describe('createFailureReporter', () => {
  it('never passes the full key on', async () => {
    const report = vi.fn().mockResolvedValue(undefined);
    await createFailureReporter(report, () => Promise.resolve(null))({
      where: 'x',
      error: null,
      licenseKey: key,
    });

    expect(JSON.stringify(report.mock.calls)).not.toContain(key);
  });
});
