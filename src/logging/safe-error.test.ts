import { DrizzleQueryError } from 'drizzle-orm/errors';
import { describe, expect, it } from 'vitest';
import { toSafeError } from './safe-error';

const key = 'WBP-ABCD-EFGH-JKMN-PQRS';
const hash = 'a'.repeat(64);

describe('toSafeError', () => {
  it('drops query parameters from the message, the stack and the fields', () => {
    const cause = Object.assign(new Error('connection refused'), { code: 'ECONNREFUSED' });
    const safe = toSafeError(
      new DrizzleQueryError('select * from x where "key" = $1', [key, 'ten-khach'], cause),
    );

    expect(JSON.stringify(safe)).not.toContain(key);
    expect(JSON.stringify(safe)).not.toContain('ten-khach');
    expect(safe.cause).toBe('connection refused');
    expect(safe.code).toBe('ECONNREFUSED');
    expect(safe.query).toContain('select * from x');
    expect(safe.stack).toContain('    at ');
  });

  it('masks keys, emails and hashes repeated by the database', () => {
    const safe = toSafeError(new Error(`bad value "${key}" for admin@shop.com ${hash}`));

    expect(safe.message).toBe('bad value "***" for *** ***');
    expect(safe.stack).not.toContain('admin@shop.com');
  });

  it('accepts things that are not errors', () => {
    expect(toSafeError(`oops ${key}`)).toEqual({ type: 'string', message: 'oops ***' });
  });
});
