export interface SafeError {
  type: string;
  message: string;
  code?: string;
  cause?: string;
  query?: string;
  stack?: string;
}

const MASK = '***';
const PARAMS_SECTION = /\nparams:[\s\S]*$/;
const SECRET_PATTERNS = [
  /WBP(?:-[0-9A-Z]{4}){4}/gi,
  /[^\s@'"(),=]+@[^\s@'"(),=]+\.[a-z]{2,}/gi,
  /\b[0-9a-f]{64}\b/gi,
];

function mask(text: string): string {
  return SECRET_PATTERNS.reduce((result, pattern) => result.replace(pattern, MASK), text);
}

function clean(text: string): string {
  return mask(text.replace(PARAMS_SECTION, ''));
}

function codeOf(error: Error | undefined): string | undefined {
  if (error === undefined || !('code' in error)) return undefined;
  const { code } = error;
  return typeof code === 'string' || typeof code === 'number' ? String(code) : undefined;
}

function framesOf(error: Error): string | undefined {
  const { stack, message } = error;
  const start = stack?.indexOf(message) ?? -1;
  return start < 0 ? undefined : stack?.slice(start + message.length);
}

export function toSafeError(value: unknown): SafeError {
  if (!(value instanceof Error)) return { type: typeof value, message: clean(String(value)) };
  const cause = value.cause instanceof Error ? value.cause : undefined;
  const code = codeOf(value) ?? codeOf(cause);
  const frames = framesOf(value);
  const message = clean(value.message);
  return {
    type: value.constructor.name,
    message,
    ...(code === undefined ? {} : { code }),
    ...(cause === undefined ? {} : { cause: clean(cause.message) }),
    ...('query' in value && typeof value.query === 'string' ? { query: mask(value.query) } : {}),
    ...(frames === undefined ? {} : { stack: `${message}${mask(frames)}` }),
  };
}
