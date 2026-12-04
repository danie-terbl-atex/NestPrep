import { hash } from 'node:crypto';

import {
  Timestamp,
  type CollectionReference,
  type DocumentReference,
  type Firestore,
  type Transaction,
} from 'firebase-admin/firestore';
import { z } from 'zod';

import { householdRef } from '../household/documents';
import { DEFAULT_SLEEP } from './perch_policy';

export const PERCH_PAIRINGS = 'perchPairings';
export const PERCH_CREDENTIALS = 'perchCredentials';
export const PERCHES = 'perches';

export function secretHash(secret: string): string {
  return hash('sha256', secret, 'hex');
}

export function perchPairingRef(store: Firestore, code: string): DocumentReference {
  return store.collection(PERCH_PAIRINGS).doc(code);
}

export function perchCredentialRef(store: Firestore, hashed: string): DocumentReference {
  return store.collection(PERCH_CREDENTIALS).doc(hashed);
}

export function perchesOf(store: Firestore, householdId: string): CollectionReference {
  return householdRef(store, householdId).collection(PERCHES);
}

export function perchRef(
  store: Firestore,
  householdId: string,
  perchId: string,
): DocumentReference {
  return perchesOf(store, householdId).doc(perchId);
}

export async function readChildPerches(
  transaction: Transaction,
  store: Firestore,
  householdId: string,
  memberId: string,
): Promise<DocumentReference[]> {
  const [perches, credentials] = await Promise.all([
    transaction.get(perchesOf(store, householdId).where('memberId', '==', memberId)),
    transaction.get(
      store
        .collection(PERCH_CREDENTIALS)
        .where('householdId', '==', householdId)
        .where('memberId', '==', memberId),
    ),
  ]);
  return [...perches.docs, ...credentials.docs].map((doc) => doc.ref);
}

export const perchPairingDocument = z.object({
  secretHash: z.string().min(1),
  model: z.string().nullable().default(null),
  status: z.enum(['waiting', 'linked']),
  expiresAt: z.instanceof(Timestamp),
  childName: z.string().optional(),
});
export type PerchPairingDocument = z.infer<typeof perchPairingDocument>;

export const perchCredentialDocument = z.object({
  householdId: z.string().min(1),
  perchId: z.string().min(1),
  memberId: z.string().min(1),
});
export type PerchCredentialDocument = z.infer<typeof perchCredentialDocument>;

const minute = z.number().int().min(0).max(1439);

export const perchSleep = z.object({ windDown: minute, lightsOut: minute, wake: minute });
export type PerchSleep = z.infer<typeof perchSleep>;

export const perchDocument = z.object({
  name: z.string().catch(''),
  memberId: z.string().min(1),
  sleep: perchSleep.catch(DEFAULT_SLEEP),
  lastSeenAt: z.instanceof(Timestamp).nullable().catch(null),
});
export type PerchDocument = z.infer<typeof perchDocument>;

export function parsed<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> | null {
  const result = schema.safeParse(data);
  return result.success ? result.data : null;
}
