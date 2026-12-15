import { describe, expect, it } from 'vitest';
import { displayStatus } from './display-status';

describe('displayStatus', () => {
  it('shows a pending booking as expired once its countdown reaches zero', () => {
    expect(displayStatus('PENDING', 0)).toBe('EXPIRED');
  });

  it('keeps every other case as the server says', () => {
    expect(displayStatus('PENDING', 1_000)).toBe('PENDING');
    expect(displayStatus('PROCESSING', 0)).toBe('PROCESSING');
    expect(displayStatus('CONFIRMED', 0)).toBe('CONFIRMED');
    expect(displayStatus('EXPIRED', 5_000)).toBe('EXPIRED');
  });
});
