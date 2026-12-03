import { FieldValue, type Firestore, type Transaction } from 'firebase-admin/firestore';

import { refusePoints } from './errors';
import { readBalance, stageLine } from './point_ledger';
import { requestRef } from './point_refs';
import { parseSnapshot, storedRequest, type StoredRequest } from './point_documents';

export type RewardDecision = 'fulfil' | 'decline';

export interface RewardSettled {
  readonly status: 'fulfilled' | 'declined';
  readonly request: StoredRequest;
  /** Stars given back: the cost the request recorded on *Not now*, else 0. */
  readonly returned: number;
}

/**
 * A parent hands a waiting reward over, or says not now, staged on
 * [transaction] (todos ADR-0003): the body `settleReward` and the assistants'
 * `settle_reward_request` share (assistants ADR-0007). The caller has already
 * proved the settler is family; [settledBy] is the profile recorded.
 *
 * The stars were taken when the child asked, so *Given* only records it, and
 * *Not now* returns exactly what was taken — the cost the request recorded,
 * not whatever the reward costs today — in the same transaction as the status.
 */
export async function settleRewardRequest(
  transaction: Transaction,
  store: Firestore,
  householdId: string,
  settledBy: string | null,
  requestId: string,
  decision: RewardDecision,
): Promise<RewardSettled> {
  const ref = requestRef(store, householdId, requestId);
  const snapshot = await transaction.get(ref);
  const stored = parseSnapshot(snapshot, storedRequest);
  if (stored === undefined) throw refusePoints('requestNotFound');
  if (stored.status !== 'waiting') throw refusePoints('alreadySettled');

  const settled = { settledAt: FieldValue.serverTimestamp(), settledBy };
  if (decision === 'fulfil') {
    transaction.update(ref, { status: 'fulfilled', ...settled });
    return { status: 'fulfilled', request: stored, returned: 0 };
  }

  const balance = await readBalance(transaction, store, householdId, stored.memberId);
  const title: unknown = snapshot.get('title');
  const returned = stored.cost ?? 0;
  transaction.update(ref, { status: 'declined', ...settled });
  stageLine(transaction, store, householdId, balance, {
    entryId: `return_${requestId}`,
    memberId: stored.memberId,
    delta: returned,
    kind: 'rewardReturned',
    sourceId: requestId,
    title: typeof title === 'string' ? title : '',
  });
  return { status: 'declined', request: stored, returned };
}
