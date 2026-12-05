import type { ErrorCode } from './error-codes';
import { errorCatalog } from './error-catalog';

export class AppError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, detail?: string) {
    super(detail ?? errorCatalog[code].message);
    this.name = 'AppError';
    this.code = code;
  }
}
