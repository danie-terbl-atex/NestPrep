import { onCall } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v2';

import { parseInput } from '../household/parse_input';
import { clientAddress } from '../shared/client_address';
import { db } from '../shared/firestore';
import { consumeRateLimit } from '../shared/rate_limit';
import { isReadableCode } from '../shared/readable_code';
import {
  type PerchPairingDocument,
  parsed,
  perchPairingDocument,
  perchPairingRef,
  secretHash,
} from './perch_documents';
import { refusePerch } from './perch_errors';
import { PERCH_CODE_LENGTH, PERCH_DEVICE_OPTIONS, PERCH_POLL_PER_ADDRESS } from './perch_policy';
import { pollPerchPairingInput } from './perch_schemas';

export type PollPerchPairingResult =
  { status: 'waiting' } | { status: 'expired' } | { status: 'linked'; childName: string };

const EXPIRED: PollPerchPairingResult = { status: 'expired' };

export const pollPerchPairing = onCall(
  PERCH_DEVICE_OPTIONS,
  async (request): Promise<PollPerchPairingResult> => {
    const { code, secret } = parseInput(pollPerchPairingInput, request.data);
    const store = db();
    if (
      !(await consumeRateLimit(store, PERCH_POLL_PER_ADDRESS, clientAddress(request.rawRequest)))
    ) {
      throw refusePerch('tooManyAttempts');
    }
    if (!isReadableCode(code, PERCH_CODE_LENGTH)) return EXPIRED;

    const hashed = secretHash(secret);
    const result = await store.runTransaction(async (transaction) => {
      const ref = perchPairingRef(store, code);
      const pairing = parsed(perchPairingDocument, (await transaction.get(ref)).data());
      const answer = perchPollAnswer(pairing, hashed, Date.now());
      if (answer.status === 'linked') transaction.delete(ref);
      return answer;
    });
    if (result.status === 'linked') logger.info('perch pairing collected');
    return result;
  },
);

export function perchPollAnswer(
  pairing: PerchPairingDocument | null,
  hashed: string,
  nowMs: number,
): PollPerchPairingResult {
  if (pairing === null || pairing.secretHash !== hashed) return EXPIRED;
  if (pairing.status === 'linked') return { status: 'linked', childName: pairing.childName ?? '' };
  return pairing.expiresAt.toMillis() <= nowMs ? EXPIRED : { status: 'waiting' };
}
