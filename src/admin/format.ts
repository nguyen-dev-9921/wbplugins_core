import type { LicenseDevice, LicenseSummary } from '#modules/license/license-admin.service';
import type { LicenseRow } from '#modules/license/license.repository';

export const DEVICE_ID_LENGTH = 12;

export function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function formatDeviceId(deviceHash: string): string {
  const visible = deviceHash.slice(0, DEVICE_ID_LENGTH).toUpperCase();
  return visible.match(/.{1,4}/g)?.join('-') ?? visible;
}

export function describeLicense(license: LicenseRow): string {
  return `#${String(license.id)} ${license.key} ${license.status} hết hạn ${formatDate(license.expiresAt)}`;
}

export function describeSummary(license: LicenseSummary): string {
  const devices = `máy ${String(license.usedDevices)}/${String(license.maxDevices)}`;
  const shops = `shop ${String(license.usedShops)}/${String(license.maxShops)}`;
  const identity = license.identity ? `, ${license.identity}` : '';
  const note = license.note ? ` — ${license.note}` : '';
  return `${describeLicense(license)}, ${devices}, ${shops}${identity}${note}`;
}

export function describeDevice(device: LicenseDevice): string {
  const seen = device.lastSeenAt.toISOString();
  return `${formatDeviceId(device.deviceHash)} "${device.deviceName}", ${String(device.shopCount)} shop, thấy lần cuối ${seen}`;
}
