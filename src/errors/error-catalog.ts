import { ErrorCode } from './error-codes';

interface ErrorCatalogEntry {
  httpStatus: number;
  message: string;
}

export const errorCatalog: Record<ErrorCode, ErrorCatalogEntry> = {
  [ErrorCode.LICENSE_INVALID]: { httpStatus: 401, message: 'License key is invalid' },
  [ErrorCode.LICENSE_EXPIRED]: { httpStatus: 403, message: 'License has expired' },
  [ErrorCode.LICENSE_REVOKED]: { httpStatus: 403, message: 'License has been revoked' },
  [ErrorCode.LICENSE_OTHER_DEVICE]: {
    httpStatus: 409,
    message: 'License has no free device slot',
  },
  [ErrorCode.LICENSE_NOT_ACTIVATED]: {
    httpStatus: 403,
    message: 'License is not activated on this device',
  },
  [ErrorCode.LICENSE_IDENTITY_TAKEN]: {
    httpStatus: 409,
    message: 'Identity is already used by another license',
  },
  [ErrorCode.SHOP_LIMIT_REACHED]: { httpStatus: 409, message: 'License has no free shop slot' },
  [ErrorCode.REQUEST_INVALID]: { httpStatus: 400, message: 'Request is invalid' },
  [ErrorCode.ROUTE_NOT_FOUND]: { httpStatus: 404, message: 'Route not found' },
  [ErrorCode.RATE_LIMITED]: { httpStatus: 429, message: 'Too many requests' },
  [ErrorCode.SERVER_ERROR]: { httpStatus: 500, message: 'Internal server error' },
  [ErrorCode.LEAD_NOT_DELIVERED]: { httpStatus: 502, message: 'Lead could not be delivered' },
};
