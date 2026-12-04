import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { onCall } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v2';

import { parseInput } from '../household/parse_input';
import { clientAddress } from '../shared/client_address';
import { db } from '../shared/firestore';
import { consumeRateLimit } from '../shared/rate_limit';
import { generateReadableCode } from '../shared/readable_code';
import { perchPairingRef, secretHash } from './perch_documents';
import { refusePerch } from './perch_errors';
import {
  PERCH_CODE_LENGTH,
  PERCH_CODE_LIFETIME_MS,
  PERCH_DEVICE_OPTIONS,
  PERCH_POLL_SECONDS,
  PERCH_START_OVERALL,
  PERCH_START_PER_ADDRESS,
} from './perch_policy';
import { startPerchPairingInput } from './perch_schemas';

const CODE_ATTEMPTS = 5;

export const startPerchPairing = onCall(PERCH_DEVICE_OPTIONS, async (request) => {
  const input = parseInput(startPerchPairingInput, request.data);
  const store = db();
  const allowed =
    (await consumeRateLimit(store, PERCH_START_OVERALL, 'all')) &&
    (await consumeRateLimit(store, PERCH_START_PER_ADDRESS, clientAddress(request.rawRequest)));
  if (!allowed) throw refusePerch('tooManyAttempts');

  const expiresAt = Timestamp.fromMillis(Date.now() + PERCH_CODE_LIFETIME_MS);
  const pairing = {
    secretHash: secretHash(input.secret),
    model: input.model ?? null,
    status: 'waiting',
    createdAt: FieldValue.serverTimestamp(),
    expiresAt,
  };

  for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt += 1) {
    const code = generateReadableCode(PERCH_CODE_LENGTH);
    if (await createIfFree(store, code, pairing)) {
      logger.info('perch pairing started');
      return { code, expiresAt: expiresAt.toMillis(), pollSeconds: PERCH_POLL_SECONDS };
    }
  }
  throw new Error('no free perch code after several attempts');
});

async function createIfFree(
  store: Firestore,
  code: string,
  pairing: Record<string, unknown>,
): Promise<boolean> {
  return store.runTransaction(async (transaction) => {
    const ref = perchPairingRef(store, code);
    if ((await transaction.get(ref)).exists) return false;
    transaction.create(ref, pairing);
    return true;
  });
}
