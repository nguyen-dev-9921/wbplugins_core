import type { AuditAction, LicenseStatus } from '#db/schema';

export const ADMIN_API_PATHS = {
  login: '/v1/admin/login',
  logout: '/v1/admin/logout',
  me: '/v1/admin/me',
  licenses: '/v1/admin/licenses',
  license: '/v1/admin/licenses/:id',
  key: '/v1/admin/licenses/:id/key',
  extend: '/v1/admin/licenses/:id/extend',
  revoke: '/v1/admin/licenses/:id/revoke',
  resetDevice: '/v1/admin/licenses/:id/reset-device',
} as const;

export const ADMIN_REQUEST_HEADER = 'x-admin-request';

export interface AdminLoginRequest {
  email: string;
  password: string;
}

export interface AdminAccount {
  email: string;
}

export interface AdminLicense {
  id: number;
  keyTail: string;
  identity: string | null;
  status: LicenseStatus;
  expiresAt: string;
  createdAt: string;
  note: string | null;
  maxDevices: number;
  maxShops: number;
  usedDevices: number;
  usedShops: number;
  lastSeenAt: string | null;
}

export interface AdminDevice {
  deviceHash: string;
  deviceName: string;
  shopCount: number;
  lastSeenAt: string;
}

export interface AdminHistoryEntry {
  action: AuditAction;
  errorCode: number | null;
  adminEmail: string | null;
  at: string;
}

export interface AdminLicenseDetail {
  license: AdminLicense;
  devices: AdminDevice[];
  history: AdminHistoryEntry[];
}

export interface AdminCreateRequest {
  identity: string;
  months: number;
  maxDevices: number;
  maxShops: number;
  note: string | null;
}

export interface AdminCreateResponse {
  id: number;
  key: string;
  expiresAt: string;
}

export interface AdminUpdateRequest {
  identity: string;
  maxDevices: number;
  maxShops: number;
  note: string | null;
}

export interface AdminExtendRequest {
  months: number;
}

export interface AdminResetDeviceRequest {
  deviceHash: string;
}

export interface AdminKeyResponse {
  key: string;
}
