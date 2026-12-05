import { describe, expect, it } from 'vitest';
import {
  generateLicenseKey,
  hashLicenseKey,
  isLicenseKeyFormat,
  licenseKeyHint,
  normalizeLicenseKey,
} from './license-key';

describe('generateLicenseKey', () => {
  it('sinh key đúng định dạng WBP-XXXX-XXXX-XXXX-XXXX', () => {
    for (let i = 0; i < 200; i++) {
      expect(isLicenseKeyFormat(generateLicenseKey())).toBe(true);
    }
  });

  it('không lặp lại', () => {
    const keys = new Set(Array.from({ length: 1000 }, generateLicenseKey));
    expect(keys.size).toBe(1000);
  });
});

describe('normalizeLicenseKey', () => {
  it('chấp nhận chữ thường, khoảng trắng, thiếu dấu gạch', () => {
    expect(normalizeLicenseKey('  wbp abcd efgh jkmn pqrs ')).toBe('WBP-ABCD-EFGH-JKMN-PQRS');
  });

  it('đổi ký tự dễ nhầm O → 0, I/L → 1', () => {
    expect(normalizeLicenseKey('WBP-OOOO-IIII-LLLL-0000')).toBe('WBP-0000-1111-1111-0000');
  });

  it('key sai độ dài không thành key hợp lệ', () => {
    expect(isLicenseKeyFormat(normalizeLicenseKey('WBP-ABCD'))).toBe(false);
  });
});

describe('hashLicenseKey', () => {
  it('cùng một key gõ theo hai cách cho cùng hash', () => {
    expect(hashLicenseKey('wbp-abcd-efgh-jkmn-pqrs')).toBe(hashLicenseKey('WBPABCDEFGHJKMNPQRS'));
  });

  it('hash không chứa key gốc', () => {
    const key = generateLicenseKey();
    expect(hashLicenseKey(key)).not.toContain(key.slice(4, 8));
    expect(hashLicenseKey(key)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('licenseKeyHint', () => {
  it('lấy 4 ký tự cuối', () => {
    expect(licenseKeyHint('WBP-ABCD-EFGH-JKMN-PQRS')).toBe('PQRS');
  });
});
