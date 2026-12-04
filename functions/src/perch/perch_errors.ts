import { HttpsError, type FunctionsErrorCode } from 'firebase-functions/v2/https';

export const PERCH_REFUSALS = {
  notFamily: ['permission-denied', 'Only a parent can link a Perch.'],
  perchOff: ['failed-precondition', 'Perch is switched off.'],
  perchCodeNotFound: ['not-found', 'That is not a code a Perch is showing.'],
  perchCodeExpired: ['deadline-exceeded', 'That Perch code has expired.'],
  notAChild: ['failed-precondition', 'A Perch is linked to a child.'],
  tooManyAttempts: ['resource-exhausted', 'Too many tries. Wait and try again.'],
  itemNotFound: ['not-found', 'That is not something this Perch shows.'],
  itemOutOfReach: ['out-of-range', 'A Perch ticks off today and the last week only.'],
  rewardNotFound: ['not-found', 'That reward is no longer on the shelf.'],
} as const satisfies Record<string, readonly [FunctionsErrorCode, string]>;

export type PerchRefusal = keyof typeof PERCH_REFUSALS;

export function refusePerch(reason: PerchRefusal): HttpsError {
  const [code, message] = PERCH_REFUSALS[reason];
  return new HttpsError(code, message, { reason });
}
