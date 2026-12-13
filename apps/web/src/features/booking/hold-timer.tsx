import type { ReactElement } from 'react';
import { formatRemaining } from '../../lib/countdown';

const WARN_BELOW_MS = 60_000;

export function HoldTimer({ remainingMs }: { remainingMs: number }): ReactElement {
  const urgent = remainingMs <= WARN_BELOW_MS;
  return (
    <div className={urgent ? 'hold-timer hold-timer-urgent' : 'hold-timer'}>
      <span>Tickets held for</span>
      {/* role=timer isn't announced every second; the line below speaks once when time is short. */}
      <span className="hold-timer-value" role="timer" aria-label="Time left on hold">
        {formatRemaining(remainingMs)}
      </span>
      <span className="visually-hidden" aria-live="polite">
        {urgent ? 'Less than a minute left to pay.' : ''}
      </span>
    </div>
  );
}
