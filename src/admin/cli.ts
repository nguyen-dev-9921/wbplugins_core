import { parseArgs } from 'node:util';
import { z } from 'zod';
import { loadAlertEnv, loadDatabaseEnv } from '#config/env';
import { createDatabase } from '#db/client';
import { createPool } from '#db/pool';
import { AppError } from '#errors/app-error';
import { AdminAuthService } from '#modules/admin/admin-auth.service';
import { adminRepository } from '#modules/admin/admin.repository';
import { addMonths } from '#lib/dates';
import { createTelegramCaller } from '#lib/telegram';
import { createSupportSender } from '#modules/alert/telegram-alerts';
import { LicenseAdminService } from '#modules/license/license-admin.service';
import { licenseRepository } from '#modules/license/license.repository';
import { shopRepository } from '#modules/shop/shop.repository';
import {
  DEVICE_ID_LENGTH,
  describeDevice,
  describeLicense,
  describeSummary,
  formatDate,
} from './format';
import { ACCOUNT_USAGE, runAccountCommand } from './account-commands';
import { UsageError } from './usage-error';

const USAGE = `Cách dùng: npm run admin -- <lệnh> [tham số]

  create --months <n> [--devices <n>] [--shops <n>] [--identity <tên>] [--note "..."]
                                                 Tạo key mới; số máy và số shop mặc định là 1
  create --expires <YYYY-MM-DD> [...]            Tạo key hết hạn vào ngày cụ thể
  limits <id> [--devices <n>] [--shops <n>]      Đổi số máy, số shop
  devices <id>                                   Liệt kê máy đang gắn với key
  extend <id> --months <n>                       Gia hạn thêm n tháng
  revoke <id>                                    Khóa key
  reset-device <id> [--device <mã máy>]          Gỡ một máy, hoặc mọi máy nếu không ghi mã
  list                                           Liệt kê mọi key
  find --identity <tên>                          Tìm key theo identity của khách
${ACCOUNT_USAGE}`;

const MAX_MONTHS = 120;
const IDENTITY_MAX_LENGTH = 100;
const MIN_DEVICE_PREFIX_LENGTH = 8;
const MAX_LIMIT = 1000;
const monthsSchema = z.coerce.number().int().min(1).max(MAX_MONTHS);
const idSchema = z.string().regex(/^\d+$/, 'id phải là số').transform(Number);
const identitySchema = z.string().trim().min(1).max(IDENTITY_MAX_LENGTH);
const dateSchema = z.iso.date().transform((value) => new Date(`${value}T00:00:00Z`));
const limitSchema = z.coerce.number().int().min(1).max(MAX_LIMIT);
const devicePrefixSchema = z
  .string()
  .transform((value) => value.replaceAll('-', '').toLowerCase())
  .pipe(
    z
      .string()
      .regex(/^[0-9a-f]+$/)
      .min(MIN_DEVICE_PREFIX_LENGTH)
      .max(DEVICE_ID_LENGTH),
  );

function requireValue<T extends z.ZodType>(schema: T, value: unknown, name: string): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw new UsageError(`Tham số ${name} không hợp lệ`);
  return result.data;
}

function optionalValue<T extends z.ZodType>(
  schema: T,
  value: unknown,
  name: string,
): z.infer<T> | undefined {
  return value === undefined ? undefined : requireValue(schema, value, name);
}

function readLimits(values: { devices?: string; shops?: string }) {
  const maxDevices = optionalValue(limitSchema, values.devices, '--devices');
  const maxShops = optionalValue(limitSchema, values.shops, '--shops');
  return {
    ...(maxDevices === undefined ? {} : { maxDevices }),
    ...(maxShops === undefined ? {} : { maxShops }),
  };
}

async function run(
  admin: LicenseAdminService,
  auth: AdminAuthService,
  argv: string[],
): Promise<void> {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      months: { type: 'string' },
      expires: { type: 'string' },
      note: { type: 'string' },
      identity: { type: 'string' },
      devices: { type: 'string' },
      shops: { type: 'string' },
      device: { type: 'string' },
    },
  });
  const [command, rawId] = positionals;
  if (command && (await runAccountCommand(auth, command, rawId))) return;

  switch (command) {
    case 'create': {
      const expiresAt =
        values.expires !== undefined
          ? requireValue(dateSchema, values.expires, '--expires')
          : addMonths(new Date(), requireValue(monthsSchema, values.months, '--months'));
      const identity =
        values.identity === undefined
          ? null
          : requireValue(identitySchema, values.identity, '--identity');
      const created = await admin.create({
        expiresAt,
        identity,
        note: values.note ?? null,
        ...readLimits(values),
      });
      console.log(`Đã tạo key #${String(created.id)}, hết hạn ${formatDate(created.expiresAt)}:`);
      console.log(`\n  ${created.key}\n`);
      return;
    }
    case 'extend': {
      const id = requireValue(idSchema, rawId, '<id>');
      const months = requireValue(monthsSchema, values.months, '--months');
      console.log(`Đã gia hạn: ${describeLicense(await admin.extend(id, months))}`);
      return;
    }
    case 'revoke': {
      const id = requireValue(idSchema, rawId, '<id>');
      console.log(`Đã khóa: ${describeLicense(await admin.revoke(id))}`);
      return;
    }
    case 'limits': {
      const id = requireValue(idSchema, rawId, '<id>');
      const limits = readLimits(values);
      if (Object.keys(limits).length === 0) throw new UsageError('Cần --devices hoặc --shops');
      const license = await admin.setLimits(id, limits);
      console.log(
        `Đã đổi giới hạn key #${String(id)}: ${String(license.maxDevices)} máy, ${String(license.maxShops)} shop.`,
      );
      return;
    }
    case 'devices': {
      const devices = await admin.devices(requireValue(idSchema, rawId, '<id>'));
      console.log(
        devices.length === 0 ? 'Key chưa gắn máy nào.' : devices.map(describeDevice).join('\n'),
      );
      return;
    }
    case 'reset-device': {
      const id = requireValue(idSchema, rawId, '<id>');
      const prefix = optionalValue(devicePrefixSchema, values.device, '--device');
      const removed = await admin.resetDevice(id, prefix);
      console.log(
        removed
          ? `Đã gỡ máy khỏi key #${String(id)}.`
          : `Không có máy nào để gỡ ở key #${String(id)}.`,
      );
      return;
    }
    case 'list': {
      const licenses = await admin.list();
      console.log(
        licenses.length === 0 ? 'Chưa có key nào.' : licenses.map(describeSummary).join('\n'),
      );
      return;
    }
    case 'find': {
      const identity = requireValue(identitySchema, values.identity, '--identity');
      const licenses = await admin.findByIdentity(identity);
      console.log(
        licenses.length === 0
          ? `Không có key nào của ${identity}.`
          : licenses.map(describeSummary).join('\n'),
      );
      return;
    }
    default:
      throw new UsageError(command ? `Không có lệnh "${command}"` : 'Thiếu lệnh');
  }
}

async function main(): Promise<void> {
  const pool = createPool(loadDatabaseEnv().DATABASE_URL);
  const db = createDatabase(pool);
  const now = () => new Date();
  const alertEnv = loadAlertEnv();
  const admin = new LicenseAdminService({
    db,
    repo: licenseRepository,
    shopRepo: shopRepository,
    now,
    notify: createSupportSender(alertEnv, createTelegramCaller(alertEnv.TELEGRAM_BOT_TOKEN)),
  });
  const auth = new AdminAuthService({ db, repo: adminRepository, now });
  try {
    await run(admin, auth, process.argv.slice(2));
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  if (error instanceof UsageError) {
    console.error(`${error.message}\n\n${USAGE}`);
  } else if (error instanceof AppError) {
    console.error(`Lỗi ${String(error.code)}: ${error.message}`);
  } else {
    console.error(error);
  }
  process.exitCode = 1;
});
