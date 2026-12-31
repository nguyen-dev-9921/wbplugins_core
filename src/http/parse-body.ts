import { z } from 'zod';
import { ErrorCode } from '#errors/error-codes';
import { AppError } from '#errors/app-error';
import { stripControlChars } from './strip-control-chars';

export function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(stripControlChars(body));
  if (!result.success) {
    throw new AppError(ErrorCode.REQUEST_INVALID, z.prettifyError(result.error));
  }
  return result.data;
}
