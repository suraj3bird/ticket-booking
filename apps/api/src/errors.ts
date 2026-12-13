import type { ErrorCode } from '@ticket-booking/shared';

// Domain errors carry a code, never an HTTP status. The error handler maps codes
// to statuses, so services stay free of HTTP concepts.
export abstract class AppError extends Error {
  abstract readonly code: ErrorCode;

  constructor(
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class UnauthorizedError extends AppError {
  readonly code = 'UNAUTHORIZED';
}

export class NotFoundError extends AppError {
  readonly code = 'NOT_FOUND';
}

export class ValidationError extends AppError {
  readonly code = 'VALIDATION_ERROR';
}
