const CONTROL_CHARS_EXCEPT_WHITESPACE = /[^\P{Cc}\t\n\r]/gu;
const MAX_DEPTH = 5;

export function stripControlChars(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return value.replace(CONTROL_CHARS_EXCEPT_WHITESPACE, '');
  if (depth >= MAX_DEPTH || typeof value !== 'object' || value === null) return value;
  if (Array.isArray(value)) return value.map((item) => stripControlChars(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, stripControlChars(item, depth + 1)]),
  );
}
