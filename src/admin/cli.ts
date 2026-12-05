import { parseArgs } from 'node:util';
import { z } from 'zod';
import { loadDatabaseEnv } from '#config/env';
import { createDatabase } from '#db/client';
import { createPool } from '#db/pool';
import { AppError } from '#errors/app-error';
import { addMonths } from '#lib/dates';
import { LicenseAdminService } from '#modules/license/license-admin.service';
import {
  licenseRepository,
  type LicenseRow,
  type LicenseWithActivation,
} from '#modules/license/license.repository';

const USAGE = `Cách dùng: npm run admin -- <lệnh> [tham số]

  create --months <n> [--note "<ghi chú>"]       Tạo key mới, có hạn n tháng (in key một lần)
  create --expires <YYYY-MM-DD> [--note "..."]   Tạo key hết hạn vào ngày cụ thể
  extend <id> --months <n>                       Gia hạn thêm n tháng
  revoke <id>                                    Khóa key
  reset-device <id>                              Gỡ máy đang gắn với key
  list                                           Liệt kê mọi key`;

const MAX_MONTHS = 120;
const monthsSchema = z.coerce.number().int().min(1).max(MAX_MONTHS);
const idSchema = z.string().regex(/^\d+$/, 'id phải là số').transform(Number);
const dateSchema = z.iso.date().transform((value) => new Date(`${value}T00:00:00Z`));

class UsageError extends Error {}

function requireValue<T extends z.ZodType>(schema: T, value: unknown, name: string): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw new UsageError(`Tham số ${name} không hợp lệ`);
  return result.data;
}

function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function describe(license: LicenseRow): string {
  return `#${String(license.id)} …${license.keyHint} ${license.status} hết hạn ${formatDate(license.expiresAt)}`;
}

function describeRow(license: LicenseWithActivation): string {
  const device = license.activation
    ? `máy "${license.activation.deviceName}" (thấy lần cuối ${license.activation.lastSeenAt.toISOString()})`
    : 'chưa gắn máy';
  const note = license.note ? ` — ${license.note}` : '';
  return `${describe(license)}, ${device}${note}`;
}

async function run(admin: LicenseAdminService, argv: string[]): Promise<void> {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      months: { type: 'string' },
      expires: { type: 'string' },
      note: { type: 'string' },
    },
  });
  const [command, rawId] = positionals;

  switch (command) {
    case 'create': {
      const expiresAt =
        values.expires !== undefined
          ? requireValue(dateSchema, values.expires, '--expires')
          : addMonths(new Date(), requireValue(monthsSchema, values.months, '--months'));
      const created = await admin.create({ expiresAt, note: values.note ?? null });
      console.log(`Đã tạo key #${String(created.id)}, hết hạn ${formatDate(created.expiresAt)}:`);
      console.log(`\n  ${created.key}\n`);
      console.log('Key chỉ hiện một lần. Lưu lại và gửi cho khách.');
      return;
    }
    case 'extend': {
      const id = requireValue(idSchema, rawId, '<id>');
      const months = requireValue(monthsSchema, values.months, '--months');
      console.log(`Đã gia hạn: ${describe(await admin.extend(id, months))}`);
      return;
    }
    case 'revoke': {
      const id = requireValue(idSchema, rawId, '<id>');
      console.log(`Đã khóa: ${describe(await admin.revoke(id))}`);
      return;
    }
    case 'reset-device': {
      const id = requireValue(idSchema, rawId, '<id>');
      const removed = await admin.resetDevice(id);
      console.log(
        removed ? `Đã gỡ máy khỏi key #${String(id)}.` : `Key #${String(id)} chưa gắn máy nào.`,
      );
      return;
    }
    case 'list': {
      const licenses = await admin.list();
      console.log(
        licenses.length === 0 ? 'Chưa có key nào.' : licenses.map(describeRow).join('\n'),
      );
      return;
    }
    default:
      throw new UsageError(command ? `Không có lệnh "${command}"` : 'Thiếu lệnh');
  }
}

async function main(): Promise<void> {
  const pool = createPool(loadDatabaseEnv().DATABASE_URL);
  const admin = new LicenseAdminService({
    db: createDatabase(pool),
    repo: licenseRepository,
    now: () => new Date(),
  });
  try {
    await run(admin, process.argv.slice(2));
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
