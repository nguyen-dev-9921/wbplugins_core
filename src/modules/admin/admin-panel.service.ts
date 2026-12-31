import type { LicenseAdminService, LicenseSummary } from '#modules/license/license-admin.service';
import { addMonths } from '#lib/dates';
import type { AdminIdentity } from './admin-auth.service';
import type {
  AdminCreateRequest,
  AdminCreateResponse,
  AdminLicense,
  AdminLicenseDetail,
  AdminUpdateRequest,
} from './admin.types';

const HISTORY_LIMIT = 30;
const KEY_TAIL_LENGTH = 4;

export interface AdminPanelServiceDeps {
  licenses: LicenseAdminService;
  now: () => Date;
}

function toAdminLicense(license: LicenseSummary): AdminLicense {
  const { key, expiresAt, createdAt, lastSeenAt, ...rest } = license;
  return {
    ...rest,
    keyTail: key.slice(-KEY_TAIL_LENGTH),
    expiresAt: expiresAt.toISOString(),
    createdAt: createdAt.toISOString(),
    lastSeenAt: lastSeenAt?.toISOString() ?? null,
  };
}

export class AdminPanelService {
  readonly #deps: AdminPanelServiceDeps;

  constructor(deps: AdminPanelServiceDeps) {
    this.#deps = deps;
  }

  async list(): Promise<AdminLicense[]> {
    const licenses = await this.#deps.licenses.list();
    return licenses.map(toAdminLicense);
  }

  async detail(id: number): Promise<AdminLicenseDetail> {
    const { licenses } = this.#deps;
    const license = await licenses.find(id);
    const [devices, history] = await Promise.all([
      licenses.devices(id),
      licenses.history(id, HISTORY_LIMIT),
    ]);
    return {
      license: toAdminLicense(license),
      devices: devices.map((device) => ({
        deviceHash: device.deviceHash,
        deviceName: device.deviceName,
        shopCount: device.shopCount,
        lastSeenAt: device.lastSeenAt.toISOString(),
      })),
      history: history.map(({ createdAt, ...entry }) => ({
        ...entry,
        at: createdAt.toISOString(),
      })),
    };
  }

  async key(id: number): Promise<string> {
    return (await this.#deps.licenses.find(id)).key;
  }

  async create(admin: AdminIdentity, request: AdminCreateRequest): Promise<AdminCreateResponse> {
    const { licenses, now } = this.#deps;
    const { months, ...input } = request;
    const created = await licenses
      .actingAs(admin.adminId, admin.email)
      .create({ ...input, expiresAt: addMonths(now(), months) });
    return { id: created.id, key: created.key, expiresAt: created.expiresAt.toISOString() };
  }

  async update(admin: AdminIdentity, id: number, request: AdminUpdateRequest): Promise<void> {
    await this.#deps.licenses.actingAs(admin.adminId, admin.email).update(id, request);
  }

  async extend(admin: AdminIdentity, id: number, months: number): Promise<void> {
    await this.#deps.licenses.actingAs(admin.adminId, admin.email).extend(id, months);
  }

  async revoke(admin: AdminIdentity, id: number): Promise<void> {
    await this.#deps.licenses.actingAs(admin.adminId, admin.email).revoke(id);
  }

  async resetDevice(admin: AdminIdentity, id: number, deviceHash: string): Promise<void> {
    await this.#deps.licenses.actingAs(admin.adminId, admin.email).resetDevice(id, deviceHash);
  }
}
