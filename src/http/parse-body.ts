import { z } from 'zod';
import { ErrorCode } from '#errors/error-codes';
import { AppError } from '#errors/app-error';

export function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new AppError(ErrorCode.REQUEST_INVALID, z.prettifyError(result.error));
  }
  return result.data;
}
