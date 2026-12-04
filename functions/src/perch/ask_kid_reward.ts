import { FieldValue } from 'firebase-admin/firestore';
import { onCall } from 'firebase-functions/v2/https';

import { REWARD_REQUESTS, rewardRef } from '../chore_points/point_refs';
import { parseInput } from '../household/parse_input';
import { db } from '../shared/firestore';
import { readLinkedPerch } from './perch_access';
import { refusePerch } from './perch_errors';
import { PERCH_ASK_PER_CREDENTIAL, PERCH_DEVICE_OPTIONS } from './perch_policy';
import { askKidRewardInput } from './perch_schemas';

export type AskKidRewardResult = { status: 'unlinked' } | { status: 'asked' };

export const askKidReward = onCall(
  PERCH_DEVICE_OPTIONS,
  async (request): Promise<AskKidRewardResult> => {
    const input = parseInput(askKidRewardInput, request.data);
    const store = db();
    const linked = await readLinkedPerch(store, input.secret, PERCH_ASK_PER_CREDENTIAL);
    if (linked === null) return { status: 'unlinked' };
    const { home, memberId } = linked;
    const ref = home.collection(REWARD_REQUESTS).doc(`perch_${linked.perchId}_${input.requestId}`);

    await store.runTransaction(async (transaction) => {
      const [reward, earlier] = await Promise.all([
        transaction.get(rewardRef(store, home.id, input.rewardId)),
        transaction.get(ref),
      ]);
      if (earlier.exists) return;
      if (!reward.exists) throw refusePerch('rewardNotFound');
      transaction.create(ref, {
        rewardId: input.rewardId,
        memberId,
        requestedBy: memberId,
        requestedAt: FieldValue.serverTimestamp(),
      });
    });
    return { status: 'asked' };
  },
);
