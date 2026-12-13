import type { TierCode } from '@ticket-booking/shared';
import { AppError } from '../../errors.js';

export class SoldOutError extends AppError {
  readonly code = 'SOLD_OUT';

  constructor(tier: TierCode, requested: number, available: number) {
    super(`Only ${available} ${tier} tickets left`, { tier, requested, available });
  }
}

export class PaymentFailedError extends AppError {
  readonly code = 'PAYMENT_FAILED';

  constructor(holdExpiresAt: Date) {
    // The hold is kept, so the client can retry until it expires.
    super('Payment was declined. You can retry until the hold expires.', {
      holdExpiresAt: holdExpiresAt.toISOString(),
    });
  }
}

export class PaymentInProgressError extends AppError {
  readonly code = 'PAYMENT_IN_PROGRESS';

  constructor() {
    super('A payment for this booking is already in progress');
  }
}

export class HoldExpiredError extends AppError {
  readonly code = 'HOLD_EXPIRED';

  constructor() {
    super('The hold on these tickets has expired');
  }
}

export class IdempotencyMismatchError extends AppError {
  readonly code = 'IDEMPOTENCY_MISMATCH';

  constructor() {
    super('This Idempotency-Key was already used with a different request');
  }
}
