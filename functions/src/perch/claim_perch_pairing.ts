import { FieldValue } from 'firebase-admin/firestore';
import { onCall } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v2';

import { isFamilyRole } from '../household/access';
import { memberRef, readHousehold, roleOf } from '../household/documents';
import { refuse } from '../household/errors';
import { parseInput, requireUid } from '../household/parse_input';
import { readFlag } from '../shared/feature_flags';
import { db } from '../shared/firestore';
import { consumeRateLimit } from '../shared/rate_limit';
import { isReadableCode } from '../shared/readable_code';
import { firstName } from '../frames/frame_day';
import {
  parsed,
  perchCredentialDocument,
  perchCredentialRef,
  perchPairingDocument,
  perchPairingRef,
  perchRef,
  perchesOf,
  readChildPerches,
} from './perch_documents';
import { refusePerch } from './perch_errors';
import { DEFAULT_SLEEP, PERCH_CLAIM_PER_UID, PERCH_CODE_LENGTH } from './perch_policy';
import { claimPerchPairingInput } from './perch_schemas';

export const claimPerchPairing = onCall(async (request) => {
  const uid = requireUid(request.auth);
  const input = parseInput(claimPerchPairingInput, request.data);
  const store = db();

  if (!(await consumeRateLimit(store, PERCH_CLAIM_PER_UID, uid))) {
    throw refusePerch('tooManyAttempts');
  }
  if (!(await readFlag(store, 'perch', input.householdId))) throw refusePerch('perchOff');
  if (!isReadableCode(input.code, PERCH_CODE_LENGTH)) throw refusePerch('perchCodeNotFound');

  const perchId = perchesOf(store, input.householdId).doc().id;

  await store.runTransaction(async (transaction) => {
    const household = await readHousehold(transaction, store, input.householdId, () =>
      refuse('householdNotFound'),
    );
    const role = roleOf(household, uid);
    if (role === undefined) throw refuse('notAMember');
    if (!isFamilyRole(role)) throw refusePerch('notFamily');

    const child = (
      await transaction.get(memberRef(store, input.householdId, input.memberId))
    ).data();
    if (child?.['role'] !== 'kid') throw refusePerch('notAChild');
    const childName =
      typeof child['displayName'] === 'string' ? firstName(child['displayName']) : '';

    const earlierForChild = await readChildPerches(
      transaction,
      store,
      input.householdId,
      input.memberId,
    );

    const pairingRef = perchPairingRef(store, input.code);
    const pairing = parsed(perchPairingDocument, (await transaction.get(pairingRef)).data());
    if (pairing === null) throw refusePerch('perchCodeNotFound');
    if (pairing.status !== 'waiting' || pairing.expiresAt.toMillis() <= Date.now()) {
      throw refusePerch('perchCodeExpired');
    }

    const credentialRef = perchCredentialRef(store, pairing.secretHash);
    const earlier = parsed(perchCredentialDocument, (await transaction.get(credentialRef)).data());
    if (earlier !== null) transaction.delete(perchRef(store, earlier.householdId, earlier.perchId));
    for (const replaced of earlierForChild) {
      if (!replaced.isEqual(credentialRef)) transaction.delete(replaced);
    }

    const linkedBy = household.profiles?.[uid];
    transaction.create(perchRef(store, input.householdId, perchId), {
      name: input.name,
      memberId: input.memberId,
      sleep: DEFAULT_SLEEP,
      model: pairing.model,
      linkedBy: typeof linkedBy === 'string' ? linkedBy : null,
      linkedAt: FieldValue.serverTimestamp(),
      lastSeenAt: null,
    });
    transaction.set(credentialRef, {
      householdId: input.householdId,
      perchId,
      memberId: input.memberId,
      createdAt: FieldValue.serverTimestamp(),
    });
    transaction.update(pairingRef, { status: 'linked', childName });
  });

  logger.info('perch linked', { householdId: input.householdId });
  return { perchId };
});
