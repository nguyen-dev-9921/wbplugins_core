import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ErrorCode, type ApiErrorBody } from '#errors/error-codes';
import { AppError } from '#errors/app-error';
import { errorCatalog } from '#errors/error-catalog';

import type { ServerFailure } from '#modules/alert/server-alert.service';

const HTTP_BAD_REQUEST = 400;
const HTTP_SERVER_ERROR = 500;

function requestContext(request: FastifyRequest, fields: object): object {
  return { method: request.method, url: request.url, ...fields };
}

export function sendError(
  reply: FastifyReply,
  code: ErrorCode,
  message: string = errorCatalog[code].message,
): FastifyReply {
  const body: ApiErrorBody = { error: { code, message } };
  return reply.status(errorCatalog[code].httpStatus).send(body);
}

export type ReportServerFailure = (failure: ServerFailure) => void;

function routeOf(request: FastifyRequest): string {
  return `${request.method} ${request.routeOptions.url ?? request.url}`;
}

function licenseKeyOf({ body }: FastifyRequest): { licenseKey?: string } {
  if (typeof body !== 'object' || body === null || !('key' in body)) return {};
  return typeof body.key === 'string' ? { licenseKey: body.key } : {};
}

function handleError(
  error: AppError | FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
  report: ReportServerFailure,
): FastifyReply {
  if (error instanceof AppError) {
    request.log.warn(requestContext(request, { errorCode: error.code }), 'request rejected');
    const status = errorCatalog[error.code].httpStatus;
    if (status >= HTTP_SERVER_ERROR) {
      report({ where: routeOf(request), status, error, ...licenseKeyOf(request) });
    }
    return sendError(reply, error.code, error.message);
  }

  const status = error.statusCode ?? HTTP_SERVER_ERROR;
  if (status >= HTTP_BAD_REQUEST && status < HTTP_SERVER_ERROR) {
    request.log.warn(
      requestContext(request, { errorCode: ErrorCode.REQUEST_INVALID, fastifyCode: error.code }),
      'bad request',
    );
    return sendError(reply, ErrorCode.REQUEST_INVALID, error.message);
  }

  request.log.error(requestContext(request, { err: error }), 'unhandled error');
  const failure = { where: routeOf(request), status: HTTP_SERVER_ERROR, error };
  report({ ...failure, ...licenseKeyOf(request) });
  return sendError(reply, ErrorCode.SERVER_ERROR);
}

export function createErrorHandler(report: ReportServerFailure) {
  return (error: AppError | FastifyError, request: FastifyRequest, reply: FastifyReply) =>
    handleError(error, request, reply, report);
}

export function notFoundHandler(_request: FastifyRequest, reply: FastifyReply): FastifyReply {
  return sendError(reply, ErrorCode.ROUTE_NOT_FOUND);
}
