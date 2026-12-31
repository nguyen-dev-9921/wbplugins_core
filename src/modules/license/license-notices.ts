import { formatVietnamDate } from '#lib/dates';

interface NoticeLicense {
  id: number;
  identity: string | null;
  expiresAt: Date;
}

const customerOf = ({ id, identity }: NoticeLicense) => identity ?? `#${String(id)}`;

export function createdNotice(license: NoticeLicense): string {
  return `🔑 Đã tạo key cho ${customerOf(license)}, hết hạn ${formatVietnamDate(license.expiresAt)}`;
}

export function extendedNotice(license: NoticeLicense, months: number): string {
  return `⏳ Đã gia hạn key của ${customerOf(license)} thêm ${String(months)} tháng, hết hạn ${formatVietnamDate(license.expiresAt)}`;
}

export function revokedNotice(license: NoticeLicense): string {
  return `⛔ Đã khóa key của ${customerOf(license)}`;
}
