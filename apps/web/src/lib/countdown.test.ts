import { describe, expect, it } from 'vitest';
import { clockOffsetMs, formatRemaining, remainingMs } from './countdown';

const SERVER_NOW = '2027-06-19T19:00:00.000Z';
const HOLD_ENDS = '2027-06-19T19:05:00.000Z';

describe('clockOffsetMs', () => {
  it('is positive when the browser clock is behind the server', () => {
    const browserNow = Date.parse(SERVER_NOW) - 90_000;
    expect(clockOffsetMs(SERVER_NOW, browserNow)).toBe(90_000);
  });

  it('is negative when the browser clock is ahead', () => {
    const browserNow = Date.parse(SERVER_NOW) + 30_000;
    expect(clockOffsetMs(SERVER_NOW, browserNow)).toBe(-30_000);
  });
});

describe('remainingMs', () => {
  it('counts down from the server deadline, whatever the browser clock says', () => {
    // Browser clock is 10 minutes slow; the hold still shows 5 minutes left.
    const browserNow = Date.parse(SERVER_NOW) - 600_000;
    const offset = clockOffsetMs(SERVER_NOW, browserNow);
    expect(remainingMs(HOLD_ENDS, offset, browserNow)).toBe(300_000);
    expect(remainingMs(HOLD_ENDS, offset, browserNow + 60_000)).toBe(240_000);
  });

  it('stops at zero once the hold is over', () => {
    expect(remainingMs(HOLD_ENDS, 0, Date.parse(HOLD_ENDS))).toBe(0);
    expect(remainingMs(HOLD_ENDS, 0, Date.parse(HOLD_ENDS) + 5_000)).toBe(0);
  });
});

describe('formatRemaining', () => {
  it.each([
    [300_000, '5:00'],
    [299_500, '5:00'],
    [61_000, '1:01'],
    [9_000, '0:09'],
    [1, '0:01'],
    [0, '0:00'],
  ])('shows %i ms as %s', (ms, expected) => {
    expect(formatRemaining(ms)).toBe(expected);
  });
});
