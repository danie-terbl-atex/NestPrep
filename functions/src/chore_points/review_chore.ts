import { logger } from 'firebase-functions/v2';
import { onCall } from 'firebase-functions/v2/https';

import { db } from '../shared/firestore';
import { parseInput, requireUid } from '../household/parse_input';
import { reviewClaim } from './claim_review';
import { requireFamily } from './family_caller';
import { reviewChoreInput } from './schemas';

/**
 * A parent looks at a chore that was waiting for them (todos ADR-0003): the
 * claim is approved with its stars, or sent back with its completion deleted,
 * by `reviewClaim` on one transaction.
 *
 * Only family may do either. A kid device is refused before anything is read.
 */
export const reviewChore = onCall(async (request) => {
  const uid = requireUid(request.auth);
  const input = parseInput(reviewChoreInput, request.data);
  const store = db();

  const status = await store.runTransaction(async (transaction) => {
    const caller = await requireFamily(transaction, store, input.householdId, uid);
    const reviewed = await reviewClaim(
      transaction,
      store,
      input.householdId,
      caller,
      input.completionId,
      input.decision,
      new Date(),
    );
    return reviewed.status;
  });

  logger.info('chore reviewed', { householdId: input.householdId, status });
  return { status };
});
