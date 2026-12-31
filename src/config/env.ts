import { z } from 'zod';

const DatabaseEnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
});

const LogEnvSchema = z.object({
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  LOG_DIR: z.string().min(1).default('logs'),
  LOG_RETENTION_DAYS: z.coerce.number().int().min(1).default(14),
});

const optionalThreadId = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.coerce.number().int().positive().optional(),
);

const ServerEnvSchema = DatabaseEnvSchema.extend(LogEnvSchema.shape).extend({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  TOKEN_PRIVATE_KEY: z.string().min(1),
  TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(600),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(30),
  TRUST_PROXY: z.stringbool().default(false),
  WEB_ORIGIN: z.url().default('https://mangoplugins.click'),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_CHAT_ID: z.string().optional(),
  TELEGRAM_WEBHOOK_SECRET: z.string().optional(),
  TELEGRAM_THREAD_ID: optionalThreadId,
  TELEGRAM_ERROR_CHAT_ID: z.string().optional(),
  TELEGRAM_ERROR_THREAD_ID: optionalThreadId,
});

const AlertEnvSchema = z.object({
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_CHAT_ID: z.string().optional(),
  TELEGRAM_THREAD_ID: optionalThreadId.catch(undefined),
  TELEGRAM_ERROR_CHAT_ID: z.string().optional(),
  TELEGRAM_ERROR_THREAD_ID: optionalThreadId.catch(undefined),
});

export type AlertEnv = z.infer<typeof AlertEnvSchema>;
export type LogEnv = z.infer<typeof LogEnvSchema>;
export type DatabaseEnv = z.infer<typeof DatabaseEnvSchema>;
export type ServerEnv = z.infer<typeof ServerEnvSchema>;

function parseEnv<T extends z.ZodType>(schema: T, source: NodeJS.ProcessEnv): z.infer<T> {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new Error(`Biến môi trường không hợp lệ:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

export function loadDatabaseEnv(source: NodeJS.ProcessEnv = process.env): DatabaseEnv {
  return parseEnv(DatabaseEnvSchema, source);
}

export function loadLogEnv(source: NodeJS.ProcessEnv = process.env): LogEnv {
  return parseEnv(LogEnvSchema, source);
}

export function loadAlertEnv(source: NodeJS.ProcessEnv = process.env): AlertEnv {
  return parseEnv(AlertEnvSchema, source);
}

export function loadServerEnv(source: NodeJS.ProcessEnv = process.env): ServerEnv {
  return parseEnv(ServerEnvSchema, source);
}
