import { onCall } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v2';

import { parseInput } from '../household/parse_input';
import { db } from '../shared/firestore';
import { consumeRateLimit } from '../shared/rate_limit';
import {
  parsed,
  perchCredentialDocument,
  perchCredentialRef,
  perchRef,
  secretHash,
} from './perch_documents';
import { refusePerch } from './perch_errors';
import { PERCH_DEVICE_OPTIONS, PERCH_UNLINK_PER_CREDENTIAL } from './perch_policy';
import { unlinkPerchInput } from './perch_schemas';

const UNLINKED = { status: 'unlinked' } as const;

export const unlinkPerch = onCall(PERCH_DEVICE_OPTIONS, async (request) => {
  const { secret } = parseInput(unlinkPerchInput, request.data);
  const store = db();
  const hashed = secretHash(secret);
  const credentialRef = perchCredentialRef(store, hashed);

  if (!(await credentialRef.get()).exists) return UNLINKED;
  if (!(await consumeRateLimit(store, PERCH_UNLINK_PER_CREDENTIAL, hashed))) {
    throw refusePerch('tooManyAttempts');
  }

  const removed = await store.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(credentialRef);
    if (!snapshot.exists) return false;
    const credential = parsed(perchCredentialDocument, snapshot.data());
    if (credential !== null) {
      transaction.delete(perchRef(store, credential.householdId, credential.perchId));
    }
    transaction.delete(credentialRef);
    return true;
  });
  if (removed) logger.info('perch unlinked itself');
  return UNLINKED;
});
