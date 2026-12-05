import { describe, expect, it } from 'vitest';
import { ErrorCode } from './error-codes';
import { errorCatalog } from './error-catalog';

describe('errorCatalog', () => {
  it('mọi mã lỗi đều có HTTP status', () => {
    for (const code of Object.values(ErrorCode)) {
      expect(errorCatalog).toHaveProperty(String(code));
    }
  });

  it('không có mã trùng số', () => {
    const codes = Object.values(ErrorCode);
    expect(new Set(codes).size).toBe(codes.length);
  });
});
