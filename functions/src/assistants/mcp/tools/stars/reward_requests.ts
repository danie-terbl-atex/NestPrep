import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { z } from 'zod';

import { storedBalance } from '../../../../chore_points/point_documents';
import { REWARD_REQUESTS, balanceRef, rewardRef } from '../../../../chore_points/point_refs';
import { settleRewardRequest } from '../../../../chore_points/reward_settlement';
import { householdRef } from '../../../../household/documents';
import { requireAccess } from '../../../assistant_access';
import { AssistantRefusal } from '../../../principal';
import { consumeWriteAllowance, recordActivity } from '../../activity_log';
import type { AssistantTool } from '../../tool';
import { documentId } from '../../validators';
import { RECENT_LIMIT } from './get_stars';
import { storedReward, toolReward } from './rewards';
import { asAssistantRefusal, requireKid } from './star_documents';

/** A second ask for the same reward for the same child within this long is probably a retry. */
export const REPEAT_WINDOW_MS = 10 * 60_000;

const requestInput = z.strictObject({
  reward_id: documentId.describe('The reward, from list_rewards.'),
  member_id: documentId.describe('The child it is for, from get_household.'),
  confirm_duplicate: z
    .boolean()
    .default(false)
    .describe(
      'Set true only after a possible_duplicate refusal, when the member confirms the child gets it twice.',
    ),
});

const requestOutput = z.object({
  request_id: z.string(),
  status: z.literal('requested'),
  member_id: z.string(),
  first_name: z.string(),
  reward: toolReward,
  balance_before: z.number().int(),
  balance_after: z.number().int(),
  note: z.string(),
});

/**
 * `request_reward` (assistants ADR-0007, todos ADR-0003): a parent asks for
 * a reward on a child's behalf by writing the request the app writes — its
 * four client keys and nothing else — so `reserveRewardPoints` takes the
 * stars and sets the status, as for a request made in the app. A balance
 * that is short is refused here, so the assistant hears why instead of a
 * silent `refused` later.
 */
export const requestReward: AssistantTool<typeof requestInput, typeof requestOutput> = {
  name: 'request_reward',
  title: 'Spend a child’s stars on a reward',
  description:
    'Asks for a reward from the NestPrep shelf on a child’s behalf, spending that child’s stars. Take reward_id from list_rewards and member_id (a child) from get_household. This spends stars: confirm the reward and the child with the member first. Refused when the child does not have enough stars (get_stars shows the balance). NestPrep takes the stars a moment after the call; a reward a parent asks for is normally marked given at once, and get_stars shows the request’s status. Asking for the same reward for the same child twice within 10 minutes is refused with possible_duplicate unless confirm_duplicate is true.',
  scope: 'todos:write',
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  input: requestInput,
  output: requestOutput,
  run: async (store, principal, args, now) => {
    const access = await requireAccess(store, principal, 'todos:write', now);
    await consumeWriteAllowance(store, principal, now);
    const requests = householdRef(store, principal.householdId).collection(REWARD_REQUESTS);

    return store.runTransaction(async (transaction) => {
      const firstName = await requireKid(transaction, store, principal.householdId, args.member_id);
      const [rewardSnapshot, balanceSnapshot, recent] = await Promise.all([
        transaction.get(rewardRef(store, principal.householdId, args.reward_id)),
        transaction.get(balanceRef(store, principal.householdId, args.member_id)),
        transaction.get(
          requests
            .where('memberId', '==', args.member_id)
            .orderBy('requestedAt', 'desc')
            .limit(RECENT_LIMIT),
        ),
      ]);
      const reward = storedReward.safeParse(rewardSnapshot.data());
      if (!reward.success) {
        throw new AssistantRefusal(
          'notFound',
          'rewardNotFound',
          'That reward is not on the shelf. list_rewards gives the ids.',
        );
      }
      const balance = storedBalance.safeParse(balanceSnapshot.data() ?? {});
      const stars = balance.success ? balance.data.balance : 0;
      if (stars < reward.data.cost) {
        throw new AssistantRefusal(
          'conflict',
          'notEnoughStars',
          `${firstName} has ${String(stars)} stars and "${reward.data.title}" costs ${String(reward.data.cost)}.`,
        );
      }
      if (!args.confirm_duplicate) {
        const repeat = recent.docs.find((doc) => {
          const at: unknown = doc.get('requestedAt');
          return (
            doc.get('rewardId') === args.reward_id &&
            at instanceof Timestamp &&
            now.getTime() - at.toMillis() < REPEAT_WINDOW_MS
          );
        });
        if (repeat !== undefined) {
          throw new AssistantRefusal(
            'conflict',
            'possible_duplicate',
            `possible_duplicate: "${reward.data.title}" was just asked for ${firstName} (request ${repeat.id}). ` +
              'If the member really wants it twice, call request_reward again with confirm_duplicate: true.',
          );
        }
      }
      const ref = requests.doc();
      transaction.set(ref, {
        rewardId: args.reward_id,
        memberId: args.member_id,
        requestedBy: access.memberId,
        requestedAt: FieldValue.serverTimestamp(),
      });
      recordActivity(
        transaction,
        store,
        { principal, memberId: access.memberId },
        'request_reward',
        [{ kind: 'rewardRequest', id: ref.id }],
        now,
      );
      return {
        request_id: ref.id,
        status: 'requested' as const,
        member_id: args.member_id,
        first_name: firstName,
        reward: {
          id: args.reward_id,
          title: reward.data.title,
          cost: reward.data.cost,
          icon: reward.data.icon,
        },
        balance_before: stars,
        balance_after: stars - reward.data.cost,
        note: 'NestPrep takes the stars in a moment and marks the request; get_stars shows its status.',
      };
    });
  },
};

const settleInput = z.strictObject({
  request_id: documentId.describe('A waiting reward request, from get_stars.'),
  decision: z
    .enum(['given', 'not_now'])
    .describe(
      '"given" records it was handed over; "not_now" declines it and gives the stars back.',
    ),
});

const settleOutput = z.object({
  request_id: z.string(),
  status: z.enum(['fulfilled', 'declined']),
  member_id: z.string(),
  stars_returned: z.number().int(),
});

/**
 * `settle_reward_request` (assistants ADR-0007, todos ADR-0003): a parent
 * hands a waiting reward over or says not now through `settleRewardRequest`,
 * the same transaction body as the app's `settleReward`, which returns the
 * stars the request took on *Not now*.
 */
export const settleRewardRequestTool: AssistantTool<typeof settleInput, typeof settleOutput> = {
  name: 'settle_reward_request',
  title: 'Hand over or decline a reward',
  description:
    'Settles a NestPrep reward request that is waiting for a parent. Take request_id from get_stars (a request with status waiting). "given" records that the child got it; the stars were already taken when they asked. "not_now" declines it and gives back exactly the stars it took. Confirm with the member before declining. Refused when the request is no longer waiting.',
  scope: 'todos:write',
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  input: settleInput,
  output: settleOutput,
  run: async (store, principal, args, now) => {
    const access = await requireAccess(store, principal, 'todos:write', now);
    await consumeWriteAllowance(store, principal, now);
    try {
      return await store.runTransaction(async (transaction) => {
        const settled = await settleRewardRequest(
          transaction,
          store,
          principal.householdId,
          access.memberId,
          args.request_id,
          args.decision === 'given' ? 'fulfil' : 'decline',
        );
        recordActivity(
          transaction,
          store,
          { principal, memberId: access.memberId },
          'settle_reward_request',
          [{ kind: 'rewardRequest', id: args.request_id }],
          now,
        );
        return {
          request_id: args.request_id,
          status: settled.status,
          member_id: settled.request.memberId,
          stars_returned: settled.returned,
        };
      });
    } catch (error) {
      throw asAssistantRefusal(error);
    }
  },
};
