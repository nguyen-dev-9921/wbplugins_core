export const ErrorCode = {
  LICENSE_INVALID: 1001,
  LICENSE_EXPIRED: 1002,
  LICENSE_REVOKED: 1003,
  LICENSE_OTHER_DEVICE: 1004,
  LICENSE_NOT_ACTIVATED: 1005,
  LICENSE_IDENTITY_TAKEN: 1006,

  SHOP_LIMIT_REACHED: 2001,

  REQUEST_INVALID: 8001,
  ROUTE_NOT_FOUND: 8002,

  RATE_LIMITED: 9001,
  SERVER_ERROR: 9002,
  LEAD_NOT_DELIVERED: 9003,
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export interface ApiErrorBody {
  error: {
    code: number;
    message: string;
  };
}
