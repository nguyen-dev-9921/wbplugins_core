import { z } from 'zod';
import { deviceHash } from '#modules/license/license.schemas';
import type {
  AdminCreateRequest,
  AdminExtendRequest,
  AdminLoginRequest,
  AdminResetDeviceRequest,
  AdminUpdateRequest,
} from './admin.types';
import { PASSWORD_MAX_LENGTH } from './password';

const EMAIL_MAX_LENGTH = 200;
const IDENTITY_MAX_LENGTH = 100;
const NOTE_MAX_LENGTH = 500;
const MAX_MONTHS = 120;
const MAX_LIMIT = 1000;

const identity = z.string().trim().min(1).max(IDENTITY_MAX_LENGTH);
const note = z
  .string()
  .trim()
  .max(NOTE_MAX_LENGTH)
  .nullable()
  .transform((value) => (value === '' ? null : value));
const months = z.number().int().min(1).max(MAX_MONTHS);
const limit = z.number().int().min(1).max(MAX_LIMIT);

export const loginBodySchema = z.object({
  email: z.string().trim().min(1).max(EMAIL_MAX_LENGTH),
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
}) satisfies z.ZodType<AdminLoginRequest>;

export const createBodySchema = z.object({
  identity,
  months,
  maxDevices: limit,
  maxShops: limit,
  note,
}) satisfies z.ZodType<AdminCreateRequest>;

export const updateBodySchema = z.object({
  identity,
  maxDevices: limit,
  maxShops: limit,
  note,
}) satisfies z.ZodType<AdminUpdateRequest>;

export const extendBodySchema = z.object({ months }) satisfies z.ZodType<AdminExtendRequest>;

export const resetDeviceBodySchema = z.object({
  deviceHash,
}) satisfies z.ZodType<AdminResetDeviceRequest>;

export const licenseParamsSchema = z.object({
  id: z
    .string()
    .regex(/^\d{1,15}$/)
    .transform(Number),
});
