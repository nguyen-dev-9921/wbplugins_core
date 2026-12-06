import { describe, expect, it } from 'vitest';
import { buildLoggerOptions, LOG_REDACT_PATHS } from './logger-options';

const env = { LOG_LEVEL: 'info', LOG_DIR: 'my-logs', LOG_RETENTION_DAYS: 7 } as const;

describe('buildLoggerOptions', () => {
  it('writes to two rolling files under LOG_DIR and never to the console', () => {
    const options = buildLoggerOptions(env);
    const targets = (options.transport as { targets: { target: string; level: string }[] }).targets;

    expect(targets.map((t) => t.target)).toEqual(['pino-roll', 'pino-roll']);
    expect(targets.map((t) => t.level)).toEqual(['warn', 'info']);
    expect(JSON.stringify(options.transport)).toContain('my-logs/error');
    expect(JSON.stringify(options.transport)).toContain('my-logs/app');
  });

  it('keeps retention and redaction settings', () => {
    const options = buildLoggerOptions(env);

    expect(JSON.stringify(options.transport)).toContain('"count":7');
    expect(options.redact).toEqual(LOG_REDACT_PATHS);
  });
});
