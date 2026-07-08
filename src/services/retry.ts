/**
 * immediate -> 1m -> 5m -> 30m -> 2h, stop after 5 attempts.
 * DELAYS[i] is the delay before attempt (i + 1). DELAYS[0] is unused in
 * practice (a delivery's first attempt is scheduled for "now" the moment
 * it's created), but is kept at 0 so the array reads the same as the
 * schedule it represents.
 */

export const RETRY_DELAYS_MS = [0, 60000, 300000, 1800000, 7200000];

export const MAX_ATTEMPTS = 5;

export const isMaxAttemptExhausted = (attemptNumber: number): boolean => {
  return attemptNumber >= MAX_ATTEMPTS;
};

export const nextDelayMs = (attemptNumber: number): number => {
  return RETRY_DELAYS_MS[attemptNumber] ?? 0;
};

export const computeNextAttemptTime = (attemptNumber: number): string => {
  const now = new Date();
  const nextDelay = nextDelayMs(attemptNumber);
  const nextAttemptTime = new Date(now.getTime() + nextDelay);
  return nextAttemptTime.toISOString();
};
