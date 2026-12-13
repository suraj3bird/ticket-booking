import type { TierCode } from '@ticket-booking/shared';
import { AppError } from '../../errors.js';

export class SoldOutError extends AppError {
  readonly code = 'SOLD_OUT';

  constructor(tier: TierCode, requested: number, available: number) {
    super(`Only ${available} ${tier} tickets left`, { tier, requested, available });
  }
}

export class IdempotencyMismatchError extends AppError {
  readonly code = 'IDEMPOTENCY_MISMATCH';

  constructor() {
    super('This Idempotency-Key was already used with a different request');
  }
}
