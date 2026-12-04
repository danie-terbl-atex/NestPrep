import { type DocumentReference, FieldValue, type Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';

import { type WallClock, knownZoneOr, wallClockOf } from '../calendar_sync/zoned_time';
import { householdRef } from '../household/documents';
import { consumeRateLimit, type RateLimitRule } from '../shared/rate_limit';
import {
  type PerchDocument,
  parsed,
  perchCredentialDocument,
  perchCredentialRef,
  perchDocument,
  perchRef,
  secretHash,
} from './perch_documents';
import { refusePerch } from './perch_errors';
import { LAST_SEEN_EVERY_MS } from './perch_policy';

export interface LinkedPerch {
  readonly perchId: string;
  readonly perch: PerchDocument;
  readonly memberId: string;
  readonly home: DocumentReference;
  readonly householdData: Readonly<Record<string, unknown>>;
  readonly timeZone: string | null;
  readonly clock: WallClock;
}

const householdShape = z.object({ name: z.string(), timeZone: z.string().optional() });

export async function readLinkedPerch(
  store: Firestore,
  secret: string,
  rule: RateLimitRule,
): Promise<LinkedPerch | null> {
  const hashed = secretHash(secret);
  const credentialRef = perchCredentialRef(store, hashed);

  const credential = parsed(perchCredentialDocument, (await credentialRef.get()).data());
  if (credential === null) return null;
  if (!(await consumeRateLimit(store, rule, hashed))) throw refusePerch('tooManyAttempts');

  const now = new Date();
  const ref = perchRef(store, credential.householdId, credential.perchId);
  const perch = await store.runTransaction(async (transaction): Promise<PerchDocument | null> => {
    const snapshot = await transaction.get(ref);
    const stored = parsed(perchDocument, snapshot.data());
    if (stored === null || stored.memberId !== credential.memberId) {
      transaction.delete(credentialRef);
      return null;
    }
    const seen = stored.lastSeenAt?.toMillis() ?? 0;
    if (now.getTime() - seen >= LAST_SEEN_EVERY_MS) {
      transaction.update(ref, { lastSeenAt: FieldValue.serverTimestamp() });
    }
    return stored;
  });
  if (perch === null) return null;

  const home = householdRef(store, credential.householdId);
  const householdData = (await home.get()).data() ?? {};
  const household = parsed(householdShape, householdData);
  if (household === null) return null;
  return {
    perchId: credential.perchId,
    perch,
    memberId: credential.memberId,
    home,
    householdData,
    timeZone: household.timeZone ?? null,
    clock: wallClockOf(now, knownZoneOr(household.timeZone)),
  };
}
