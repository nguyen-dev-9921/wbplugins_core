import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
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
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [check('licenses_status_check', sql`${table.status} IN ('active', 'revoked')`)],
);

export const activations = pgTable(
  'activations',
  {
    licenseId: bigint('license_id', { mode: 'number' }).primaryKey(),
    deviceHash: text('device_hash').notNull(),
    deviceName: text('device_name').notNull(),
    activatedAt: timestamptz('activated_at').notNull().defaultNow(),
    lastSeenAt: timestamptz('last_seen_at').notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'activations_license_id_fkey',
      columns: [table.licenseId],
      foreignColumns: [licenses.id],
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
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'audit_log_license_id_fkey',
      columns: [table.licenseId],
      foreignColumns: [licenses.id],
    }).onDelete('set null'),
    index('audit_log_license_id_created_at_idx').on(table.licenseId, table.createdAt.desc()),
  ],
);
