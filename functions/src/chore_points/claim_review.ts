import { FieldValue, type Firestore, type Transaction } from 'firebase-admin/firestore';

import { todayIn } from '../documents/expiry_schedule';
import { refusePoints } from './errors';
import { readBalance, stageLine } from './point_ledger';
import { claimRef, completionRef } from './point_refs';
import { parseSnapshot, storedClaim, type StoredClaim } from './point_documents';

/** Who settles a claim: the profile recorded as `settledBy`, and the zone today is counted in. */
export interface ChoreReviewer {
  readonly memberId: string | null;
  readonly timeZone: string;
}

export type ChoreDecision = 'approve' | 'sendBack';

export interface ChoreReviewed {
  readonly status: 'awarded' | 'sentBack';
  readonly claim: StoredClaim;
}

/**
 * A parent's look at a chore that was waiting for them, staged on
 * [transaction] (todos ADR-0003): the body `reviewChore` and the assistants'
 * `review_chore` share (assistants ADR-0007), so both settle a claim the same
 * way. The caller has already proved the reviewer is family.
 *
 * *Approve* moves the claim to `awarded` and writes the stars in the same
 * transaction, so a claim is never approved without its stars or paid twice.
 * *Send back* marks the claim `sentBack` and deletes the completion, so the
 * chore is undone again on the child's screen; the trigger that wakes on that
 * delete finds nothing live to reverse.
 */
export async function reviewClaim(
  transaction: Transaction,
  store: Firestore,
  householdId: string,
  reviewer: ChoreReviewer,
  completionId: string,
  decision: ChoreDecision,
  now: Date,
): Promise<ChoreReviewed> {
  const ref = claimRef(store, householdId, completionId);
  const claim = parseSnapshot(await transaction.get(ref), storedClaim);
  if (claim === undefined) throw refusePoints('claimNotFound');
  if (claim.status !== 'pending') throw refusePoints('alreadySettled');

  const settled = { settledAt: FieldValue.serverTimestamp(), settledBy: reviewer.memberId };
  if (decision === 'sendBack') {
    transaction.update(ref, { status: 'sentBack', ...settled });
    transaction.delete(completionRef(store, householdId, completionId));
    return { status: 'sentBack', claim };
  }

  const balance = await readBalance(transaction, store, householdId, claim.memberId);
  transaction.update(ref, { status: 'awarded', ...settled });
  stageLine(transaction, store, householdId, balance, {
    entryId: `chore_${completionId}_${String(claim.round)}`,
    memberId: claim.memberId,
    delta: claim.points,
    kind: 'chore',
    sourceId: completionId,
    title: claim.title,
    earnedOn: todayIn(reviewer.timeZone, now),
  });
  return { status: 'awarded', claim };
}
