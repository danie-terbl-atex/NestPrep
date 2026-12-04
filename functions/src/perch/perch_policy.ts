import type { RateLimitRule } from '../shared/rate_limit';

export const PERCH_CODE_LENGTH = 6;
export const PERCH_CODE_LIFETIME_MS = 10 * 60 * 1000;
export const PERCH_POLL_SECONDS = 4;

export const LAST_SEEN_EVERY_MS = 15 * 60 * 1000;

export const DEFAULT_SLEEP = { windDown: 19 * 60, lightsOut: 19 * 60 + 30, wake: 6 * 60 + 30 };

export const PERCH_DAY_AWAKE_SECONDS = 60;
export const PERCH_DAY_NIGHT_SECONDS = 15 * 60;

export const PERCH_DEVICE_OPTIONS = { enforceAppCheck: false } as const;

export const PERCH_START_PER_ADDRESS: RateLimitRule = {
  name: 'startPerchPairing:address',
  limit: 30,
  windowSeconds: 60 * 60,
};
export const PERCH_START_OVERALL: RateLimitRule = {
  name: 'startPerchPairing:all',
  limit: 2000,
  windowSeconds: 60 * 60,
};
export const PERCH_POLL_PER_ADDRESS: RateLimitRule = {
  name: 'pollPerchPairing:address',
  limit: 600,
  windowSeconds: 10 * 60,
};
export const PERCH_CLAIM_PER_UID: RateLimitRule = {
  name: 'claimPerchPairing:uid',
  limit: 20,
  windowSeconds: 10 * 60,
};
export const PERCH_DAY_PER_CREDENTIAL: RateLimitRule = {
  name: 'getKidDay:credential',
  limit: 360,
  windowSeconds: 60 * 60,
};
export const PERCH_TICK_PER_CREDENTIAL: RateLimitRule = {
  name: 'tickKidItem:credential',
  limit: 240,
  windowSeconds: 60 * 60,
};
export const PERCH_ASK_PER_CREDENTIAL: RateLimitRule = {
  name: 'askKidReward:credential',
  limit: 30,
  windowSeconds: 60 * 60,
};
export const PERCH_UNLINK_PER_CREDENTIAL: RateLimitRule = {
  name: 'unlinkPerch:credential',
  limit: 10,
  windowSeconds: 60 * 60,
};

export const PERCH_REQUEST_READ_LIMIT = 50;

export function isNight(minute: number, sleep: { lightsOut: number; wake: number }): boolean {
  return sleep.lightsOut <= sleep.wake
    ? minute >= sleep.lightsOut && minute < sleep.wake
    : minute >= sleep.lightsOut || minute < sleep.wake;
}

export function refreshAfterSeconds(
  minute: number,
  sleep: { lightsOut: number; wake: number },
): number {
  const untilMidnight = (24 * 60 - minute) * 60;
  const wanted = isNight(minute, sleep) ? PERCH_DAY_NIGHT_SECONDS : PERCH_DAY_AWAKE_SECONDS;
  return Math.max(1, Math.min(wanted, untilMidnight));
}
