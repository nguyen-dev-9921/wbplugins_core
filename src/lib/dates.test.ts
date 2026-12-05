import { describe, expect, it } from 'vitest';
import { addMonths, laterOf } from './dates';

const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe('addMonths', () => {
  it('cộng tháng bình thường', () => {
    expect(addMonths(utc('2026-01-15'), 1)).toEqual(utc('2026-02-15'));
    expect(addMonths(utc('2026-11-15'), 3)).toEqual(utc('2027-02-15'));
  });

  it('kẹp ngày cuối tháng', () => {
    expect(addMonths(utc('2026-01-31'), 1)).toEqual(utc('2026-02-28'));
    expect(addMonths(utc('2028-01-31'), 1)).toEqual(utc('2028-02-29'));
    expect(addMonths(utc('2026-03-31'), 1)).toEqual(utc('2026-04-30'));
  });

  it('cộng 12 tháng là sang năm', () => {
    expect(addMonths(utc('2026-12-04'), 12)).toEqual(utc('2027-12-04'));
  });
});

describe('laterOf', () => {
  it('lấy ngày muộn hơn', () => {
    expect(laterOf(utc('2026-01-01'), utc('2026-06-01'))).toEqual(utc('2026-06-01'));
    expect(laterOf(utc('2027-01-01'), utc('2026-06-01'))).toEqual(utc('2027-01-01'));
  });
});
