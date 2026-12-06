import { z } from 'zod';
import {
  DEVICE_HASH_PATTERN,
  DEVICE_NAME_MAX_LENGTH,
  type ActivateRequest,
  type DeactivateRequest,
  type ValidateRequest,
} from './license.types';

const KEY_MAX_LENGTH = 64;

export const licenseKey = z.string().min(1).max(KEY_MAX_LENGTH);
export const deviceHash = z.string().regex(DEVICE_HASH_PATTERN);
const deviceName = z.string().trim().min(1).max(DEVICE_NAME_MAX_LENGTH);

export const activateBodySchema = z.object({
  key: licenseKey,
  deviceHash,
  deviceName,
}) satisfies z.ZodType<ActivateRequest>;

export const validateBodySchema = z.object({
  key: licenseKey,
  deviceHash,
}) satisfies z.ZodType<ValidateRequest>;

export const deactivateBodySchema = validateBodySchema satisfies z.ZodType<DeactivateRequest>;
