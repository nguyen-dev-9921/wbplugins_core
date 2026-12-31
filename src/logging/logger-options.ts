import type { LoggerOptions } from 'pino';
import type { LogEnv } from '#config/env';
import { toSafeError } from './safe-error';

export const LOG_REDACT_PATHS = ['req.headers.authorization', '*.key', '*.token', '*.deviceHash'];

const ERROR_LOG_LEVEL = 'warn';
const ERROR_LOG_NAME = 'error';
const APP_LOG_NAME = 'app';

function rollTarget(env: LogEnv, name: string, level: string) {
  return {
    target: 'pino-roll',
    level,
    options: {
      file: `${env.LOG_DIR}/${name}`,
      frequency: 'daily',
      dateFormat: 'yyyy-MM-dd',
      mkdir: true,
      limit: { count: env.LOG_RETENTION_DAYS },
    },
  };
}

export function buildLoggerOptions(env: LogEnv): LoggerOptions {
  return {
    level: env.LOG_LEVEL,
    redact: LOG_REDACT_PATHS,
    serializers: { err: toSafeError },
    transport: {
      targets: [
        rollTarget(env, ERROR_LOG_NAME, ERROR_LOG_LEVEL),
        rollTarget(env, APP_LOG_NAME, env.LOG_LEVEL),
      ],
    },
  };
}
