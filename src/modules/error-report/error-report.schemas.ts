import { z } from 'zod';
import { ERROR_SOURCES, type ErrorReportRequest } from './error-report.types';

const SHORT_TEXT_MAX = 200;
const STACK_MAX = 8_000;
const LOG_LINES_MAX = 40;
const LOG_LINE_MAX = 1_100;

const shortText = z.string().max(SHORT_TEXT_MAX);
const count = z.number().int().min(0);

export const errorReportBodySchema = z.object({
  reportId: z.string().regex(/^[0-9A-Z]{6}$/),
  at: z.iso.datetime(),
  app: z.object({ version: shortText, electron: shortText, os: shortText, uptimeSec: count }),
  error: z.object({
    source: z.enum(ERROR_SOURCES),
    action: shortText,
    code: z.number().int().nullable(),
    name: shortText.nullable(),
    stack: z.string().max(STACK_MAX).nullable(),
  }),
  shop: z
    .object({
      marketplace: z.enum(['wildberries', 'ozon']),
      localId: count,
      name: shortText,
      products: count,
    })
    .nullable(),
  repeats: count,
  log: z.array(z.string().max(LOG_LINE_MAX)).max(LOG_LINES_MAX),
}) satisfies z.ZodType<ErrorReportRequest>;
