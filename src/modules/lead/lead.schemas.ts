import { z } from 'zod';
import {
  LEAD_EMAIL_MAX_LENGTH,
  LEAD_MAX_SHOPS,
  LEAD_MESSAGE_MAX_LENGTH,
  LEAD_PHONE_MAX_LENGTH,
  LEAD_PHONE_PATTERN,
  type LeadRequest,
} from './lead.types';

export const leadBodySchema = z.object({
  phone: z.string().trim().max(LEAD_PHONE_MAX_LENGTH).regex(LEAD_PHONE_PATTERN),
  email: z.email().max(LEAD_EMAIL_MAX_LENGTH).optional(),
  message: z.string().trim().max(LEAD_MESSAGE_MAX_LENGTH).optional(),
  shops: z.number().int().min(1).max(LEAD_MAX_SHOPS),
  website: z.string().max(LEAD_MESSAGE_MAX_LENGTH).optional(),
}) satisfies z.ZodType<LeadRequest>;
