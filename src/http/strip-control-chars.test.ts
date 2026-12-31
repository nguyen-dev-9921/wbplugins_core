import { describe, expect, it } from 'vitest';
import { stripControlChars } from './strip-control-chars';

describe('stripControlChars', () => {
  it('removes control characters at any level', () => {
    expect(stripControlChars({ a: 'x\u0000y', b: { c: ['\u0007z\u007f'] } })).toEqual({
      a: 'xy',
      b: { c: ['z'] },
    });
  });

  it('keeps line breaks, tabs, quotes and non-Latin text', () => {
    const text = 'O\'Brien; -- "Đỗ"\tМария\r\n<b>';
    expect(stripControlChars(text)).toBe(text);
  });

  it('leaves other values alone and survives very deep input', () => {
    expect(stripControlChars({ a: 1, b: null, c: true })).toEqual({ a: 1, b: null, c: true });
    const deep: unknown = JSON.parse('['.repeat(100_000) + ']'.repeat(100_000));
    expect(() => stripControlChars(deep)).not.toThrow();
  });
});
