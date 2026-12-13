/**
 * How far the server clock is ahead of this browser's clock. The hold countdown uses
 * this so a laptop with the wrong time still shows the server's deadline.
 */
export function clockOffsetMs(serverTime: string, receivedAtMs: number): number {
  return Date.parse(serverTime) - receivedAtMs;
}

export function remainingMs(holdExpiresAt: string, offsetMs: number, nowMs: number): number {
  return Math.max(0, Date.parse(holdExpiresAt) - (nowMs + offsetMs));
}

/** 299_500 -> "5:00". Rounds up, so "0:00" only shows once the hold is really over. */
export function formatRemaining(ms: number): string {
  const totalSeconds = Math.ceil(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
