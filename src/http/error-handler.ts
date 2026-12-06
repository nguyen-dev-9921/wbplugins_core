import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ErrorCode, type ApiErrorBody } from '#errors/error-codes';
import { AppError } from '#errors/app-error';
import { errorCatalog } from '#errors/error-catalog';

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

export function errorHandler(
  error: AppError | FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
): FastifyReply {
  if (error instanceof AppError) {
    request.log.warn(requestContext(request, { errorCode: error.code }), 'request rejected');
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
  return sendError(reply, ErrorCode.SERVER_ERROR);
}

export function notFoundHandler(_request: FastifyRequest, reply: FastifyReply): FastifyReply {
  return sendError(reply, ErrorCode.ROUTE_NOT_FOUND);
}
