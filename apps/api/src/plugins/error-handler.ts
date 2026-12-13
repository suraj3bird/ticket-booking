import type { ErrorCode } from '@ticket-booking/shared';
import type { FastifyInstance } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import { AppError } from '../errors.js';

// Typed as a full Record so adding a code without a status fails to compile.
const HTTP_STATUS: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  SOLD_OUT: 409,
  PAYMENT_FAILED: 402,
  PAYMENT_IN_PROGRESS: 409,
  HOLD_EXPIRED: 410,
  IDEMPOTENCY_MISMATCH: 422,
  INTERNAL_ERROR: 500,
};

interface ErrorBody {
  error: { code: ErrorCode; message: string; details: Record<string, unknown> };
}

function errorBody(code: ErrorCode, message: string, details = {}): ErrorBody {
  return { error: { code, message, details } };
}

// Fastify's own request errors (malformed JSON, body too large, ...) carry a 4xx statusCode.
function clientErrorStatus(err: unknown): number | undefined {
  if (typeof err !== 'object' || err === null || !('statusCode' in err)) return undefined;
  const { statusCode } = err;
  return typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500
    ? statusCode
    : undefined;
}

export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((err, request, reply) => {
    if (err instanceof AppError) {
      return reply
        .status(HTTP_STATUS[err.code])
        .send(errorBody(err.code, err.message, err.details));
    }

    if (hasZodFastifySchemaValidationErrors(err)) {
      const issues = err.validation.map((issue) => ({
        path: issue.instancePath,
        message: issue.message,
      }));
      return reply
        .status(400)
        .send(
          errorBody('VALIDATION_ERROR', 'Invalid request', { in: err.validationContext, issues }),
        );
    }

    const clientStatus = clientErrorStatus(err);
    if (clientStatus !== undefined && err instanceof Error) {
      return reply.status(clientStatus).send(errorBody('BAD_REQUEST', err.message));
    }

    // Unknown failure: log everything, tell the client nothing internal.
    request.log.error({ err }, 'unhandled error');
    return reply.status(500).send(errorBody('INTERNAL_ERROR', 'Something went wrong'));
  });

  app.setNotFoundHandler((request, reply) =>
    reply
      .status(404)
      .send(errorBody('NOT_FOUND', `Route ${request.method} ${request.url} not found`)),
  );
}
