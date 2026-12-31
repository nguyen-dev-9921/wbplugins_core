import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

const LICENSE_STATUSES = ['active', 'revoked'] as const;
const AUDIT_ACTIONS = [
  'activate',
  'deactivate',
  'admin_create',
  'admin_extend',
  'admin_revoke',
  'admin_reset_device',
  'admin_limits',
  'admin_edit',
  'shop_register',
  'shop_release',
] as const;

export type LicenseStatus = (typeof LICENSE_STATUSES)[number];
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

export const licenses = pgTable(
  'licenses',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    key: text('key').notNull().unique('licenses_key_key'),
    identity: text('identity').unique('licenses_identity_key'),
    status: text('status', { enum: LICENSE_STATUSES }).notNull().default('active'),
    expiresAt: timestamptz('expires_at').notNull(),
    note: text('note'),
    maxDevices: integer('max_devices').notNull().default(1),
    maxShops: integer('max_shops').notNull().default(1),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    check('licenses_status_check', sql`${table.status} IN ('active', 'revoked')`),
    check('licenses_limits_check', sql`${table.maxDevices} >= 1 AND ${table.maxShops} >= 1`),
  ],
);

export const activations = pgTable(
  'activations',
  {
    licenseId: bigint('license_id', { mode: 'number' }).notNull(),
    deviceHash: text('device_hash').notNull(),
    deviceName: text('device_name').notNull(),
    activatedAt: timestamptz('activated_at').notNull().defaultNow(),
    lastSeenAt: timestamptz('last_seen_at').notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'activations_pkey', columns: [table.licenseId, table.deviceHash] }),
    foreignKey({
      name: 'activations_license_id_fkey',
      columns: [table.licenseId],
      foreignColumns: [licenses.id],
    }).onDelete('cascade'),
  ],
);

export const licenseShops = pgTable(
  'license_shops',
  {
    licenseId: bigint('license_id', { mode: 'number' }).notNull(),
    shopHash: text('shop_hash').notNull(),
    deviceHash: text('device_hash').notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    primaryKey({
      name: 'license_shops_pkey',
      columns: [table.licenseId, table.shopHash, table.deviceHash],
    }),
    foreignKey({
      name: 'license_shops_activation_fkey',
      columns: [table.licenseId, table.deviceHash],
      foreignColumns: [activations.licenseId, activations.deviceHash],
    }).onDelete('cascade'),
  ],
);

export const admins = pgTable('admins', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  email: text('email').notNull().unique('admins_email_key'),
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamptz('created_at').notNull().defaultNow(),
});

export const adminLoginAttempts = pgTable('admin_login_attempts', {
  ip: text('ip').primaryKey(),
  attempts: integer('attempts').notNull(),
  expiresAt: timestamptz('expires_at').notNull(),
});

export const adminSessions = pgTable(
  'admin_sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    adminId: bigint('admin_id', { mode: 'number' }).notNull(),
    expiresAt: timestamptz('expires_at').notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'admin_sessions_admin_id_fkey',
      columns: [table.adminId],
      foreignColumns: [admins.id],
    }).onDelete('cascade'),
  ],
);

export const auditLog = pgTable(
  'audit_log',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    licenseId: bigint('license_id', { mode: 'number' }),
    action: text('action', { enum: AUDIT_ACTIONS }).notNull(),
    errorCode: integer('error_code'),
    deviceHash: text('device_hash'),
    ip: text('ip'),
    adminId: bigint('admin_id', { mode: 'number' }),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'audit_log_license_id_fkey',
      columns: [table.licenseId],
      foreignColumns: [licenses.id],
    }).onDelete('set null'),
    foreignKey({
      name: 'audit_log_admin_id_fkey',
      columns: [table.adminId],
      foreignColumns: [admins.id],
    }).onDelete('set null'),
    index('audit_log_license_id_created_at_idx').on(table.licenseId, table.createdAt.desc()),
  ],
);
