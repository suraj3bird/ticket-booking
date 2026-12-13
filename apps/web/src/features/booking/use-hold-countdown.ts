import { useEffect, useState } from 'react';
import { remainingMs } from '../../lib/countdown';

/** Milliseconds left on the hold, ticking every second. */
export function useHoldCountdown(holdExpiresAt: string, offsetMs: number): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  return remainingMs(holdExpiresAt, offsetMs, now);
}
