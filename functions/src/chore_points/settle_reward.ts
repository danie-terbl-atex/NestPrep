import { logger } from 'firebase-functions/v2';
import { onCall } from 'firebase-functions/v2/https';

import { db } from '../shared/firestore';
import { parseInput, requireUid } from '../household/parse_input';
import { requireFamily } from './family_caller';
import { settleRewardRequest } from './reward_settlement';
import { settleRewardInput } from './schemas';

/**
 * A parent hands a reward over, or says not now (todos ADR-0003), by
 * `settleRewardRequest` on one transaction: *Not now* gives back exactly the
 * stars the request took.
 */
export const settleReward = onCall(async (request) => {
  const uid = requireUid(request.auth);
  const input = parseInput(settleRewardInput, request.data);
  const store = db();

  const status = await store.runTransaction(async (transaction) => {
    const caller = await requireFamily(transaction, store, input.householdId, uid);
    const settled = await settleRewardRequest(
      transaction,
      store,
      input.householdId,
      caller.memberId,
      input.requestId,
      input.decision,
    );
    return settled.status;
  });

  logger.info('reward settled', { householdId: input.householdId, status });
  return { status };
});
