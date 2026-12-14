import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/client';
import { readSoldOut } from './sold-out';

describe('readSoldOut', () => {
  it('reads the tier and remaining count from a 409', () => {
    const error = new ApiError(409, 'SOLD_OUT', 'Only 3 VIP tickets left', {
      tier: 'VIP',
      requested: 5,
      available: 3,
    });
    expect(readSoldOut(error)).toEqual({ tier: 'VIP', available: 3 });
  });

  it('ignores other errors', () => {
    expect(readSoldOut(new ApiError(410, 'HOLD_EXPIRED', 'Hold expired'))).toBeUndefined();
  });

  it('ignores details it does not understand', () => {
    const unknownTier = new ApiError(409, 'SOLD_OUT', 'x', { tier: 'BALCONY', available: 1 });
    const noCount = new ApiError(409, 'SOLD_OUT', 'x', { tier: 'GA' });
    expect(readSoldOut(unknownTier)).toBeUndefined();
    expect(readSoldOut(noCount)).toBeUndefined();
  });
});
