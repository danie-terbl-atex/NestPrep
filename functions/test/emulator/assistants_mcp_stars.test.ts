import { Timestamp } from 'firebase-admin/firestore';
import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ASSISTANT_SCOPES, type AssistantScope } from '../../src/assistants/assistant_scopes';
import type { AssistantPrincipal } from '../../src/assistants/principal';
import { getStars } from '../../src/assistants/mcp/tools/stars/get_stars';
import {
  KID_ROUTINE_PART_KEYS,
  KID_ROUTINE_STEP_KEYS,
} from '../../src/assistants/mcp/tools/stars/kid_routine_documents';
import {
  deleteKidRoutine,
  listKidRoutines,
  saveKidRoutine,
} from '../../src/assistants/mcp/tools/stars/kid_routines';
import {
  requestReward,
  settleRewardRequestTool,
} from '../../src/assistants/mcp/tools/stars/reward_requests';
import {
  deleteReward,
  listRewards,
  saveReward,
} from '../../src/assistants/mcp/tools/stars/rewards';
import { reviewChore } from '../../src/assistants/mcp/tools/stars/review_chore';
import {
  KID_ROUTINE_KEYS,
  KID_ROUTINE_TICK_KEYS,
  REWARD_KEYS,
  REWARD_REQUEST_KEYS,
} from '../../src/assistants/mcp/tools/stars/star_documents';
import { tickKidRoutineSteps } from '../../src/assistants/mcp/tools/stars/tick_kid_routine_steps';
import { reviewChore as reviewChoreCallable } from '../../src/chore_points/review_chore';
import { reserveReward } from '../../src/chore_points/reward_reservation';
import { settleReward as settleRewardCallable } from '../../src/chore_points/settle_reward';
import { reconcileRoutine } from '../../src/kid_routines/routine_reconcile';
import {
  EMMA,
  HOUSEHOLD,
  MIA,
  NOW,
  SAM,
  STRANGER,
  THANDI,
  TODAY,
  acceptingOnly,
  bearer,
  exchange,
  modern,
  principalFor,
  rpc,
} from './assistants_mcp_fixture';
import {
  BEDTIME,
  CLAIM,
  ICE_CREAM,
  LEO,
  MORNING,
  MOVIE,
  SATURDAY,
  TASK,
  WAITING_REQUEST,
  YESTERDAY,
  activityLines,
  givenTheOakStreetStars,
  household,
  stored,
} from './assistants_mcp_stars_fixture';
import { adminDb, clearFirestore } from './emulator_harness';

/**
 * The stars tools against a real Firestore (assistants ADR-0007, todos
 * ADR-0003, kid-routines ADR-0001): every document in the app's shape, stars
 * moved only by the shared transaction bodies and the triggers' own code,
 * and every way a call is refused.
 */

const sam = principalFor(SAM);
const readOnly = principalFor(SAM, ['household:read', 'todos:read']);
const helper = principalFor(THANDI);
const without = (scope: AssistantScope): AssistantPrincipal =>
  principalFor(
    SAM,
    ASSISTANT_SCOPES.filter((each) => each !== scope),
  );

function callable<T>(uid: string, data: T): CallableRequest<T> {
  return { auth: { uid }, data } as unknown as CallableRequest<T>;
}

async function toolCall(name: string, args: Record<string, unknown>): Promise<unknown> {
  const call = modern('tools/call', { name, arguments: args });
  const reply = await exchange(acceptingOnly('t', sam), {
    body: call.body,
    headers: { ...call.headers, ...bearer('t') },
  });
  expect(reply.status).toBe(200);
  const result = rpc(reply).result as { isError?: boolean; structuredContent: unknown };
  expect(result.isError ?? false).toBe(false);
  return result.structuredContent;
}

beforeEach(async () => {
  await clearFirestore();
  await givenTheOakStreetStars();
});

describe('get_stars', () => {
  it("returns each child's stars, a live streak, the ledger, waiting chores and requests", async () => {
    const answer = await getStars.run(adminDb(), readOnly, {}, NOW);
    expect(answer.today).toBe(TODAY);
    expect(answer.children.map((child) => child.member_id)).toEqual([EMMA, LEO]);
    const [emma, leo] = answer.children;
    expect(emma).toMatchObject({
      first_name: 'Emma',
      balance: 12,
      earned: 20,
      spent: 8,
      streak_days: 3,
      best_streak: 5,
      waiting_for_approval: [
        {
          claim_id: CLAIM,
          task_id: TASK,
          title: 'Make your bed',
          points: 4,
          occurrence_date: YESTERDAY,
        },
      ],
      reward_requests: [
        {
          request_id: WAITING_REQUEST,
          title: 'Sleepover',
          cost: 8,
          status: 'waiting',
          requested_by: EMMA,
          requested_on: YESTERDAY,
        },
      ],
    });
    expect(emma?.recent.map((line) => [line.delta, line.kind, line.on])).toEqual([
      [-8, 'reward', YESTERDAY],
      [20, 'chore', '2026-10-27'],
    ]);
    expect(leo).toMatchObject({ first_name: 'Leo', balance: 0, streak_days: 0, recent: [] });
  });

  it('a streak whose last day is two days back reads as 0, as the app shows it', async () => {
    await household().collection('pointBalances').doc(EMMA).update({ streakLastDay: '2026-10-27' });
    const answer = await getStars.run(adminDb(), readOnly, { member_id: EMMA }, NOW);
    expect(answer.children).toHaveLength(1);
    expect(answer.children[0]).toMatchObject({ streak_days: 0, best_streak: 5 });
  });

  it('a request NestPrep has not counted yet reads as counting', async () => {
    await household()
      .collection('rewardRequests')
      .doc('fresh')
      .set({
        rewardId: ICE_CREAM,
        memberId: EMMA,
        requestedBy: EMMA,
        requestedAt: Timestamp.fromDate(new Date('2026-10-29T07:00:00Z')),
      });
    const answer = await getStars.run(adminDb(), readOnly, { member_id: EMMA }, NOW);
    expect(answer.children[0]?.reward_requests[0]).toMatchObject({
      request_id: 'fresh',
      status: 'counting',
      title: null,
    });
  });

  it("refuses a grown-up's id and another household's", async () => {
    for (const member_id of [MIA, STRANGER, SAM.member]) {
      await expect(getStars.run(adminDb(), readOnly, { member_id }, NOW)).rejects.toMatchObject({
        kind: 'badRequest',
        reason: 'notAChild',
      });
    }
  });

  it('refuses without todos:read, and a helper even with it', async () => {
    await expect(getStars.run(adminDb(), without('todos:read'), {}, NOW)).rejects.toMatchObject({
      kind: 'insufficientScope',
      scope: 'todos:read',
    });
    await expect(getStars.run(adminDb(), helper, {}, NOW)).rejects.toMatchObject({
      kind: 'forbidden',
      reason: 'familyOnly',
    });
  });

  it('answers through the MCP handler', async () => {
    const answer = (await toolCall('get_stars', { member_id: EMMA })) as {
      children: { balance: number }[];
    };
    expect(answer.children[0]?.balance).toBe(12);
  });
});

describe('review_chore', () => {
  it('approve pays the stars in the same transaction and records who settled it', async () => {
    const answer = await reviewChore.run(
      adminDb(),
      sam,
      { claim_id: CLAIM, decision: 'approve' },
      NOW,
    );
    expect(answer).toEqual({
      claim_id: CLAIM,
      status: 'awarded',
      member_id: EMMA,
      title: 'Make your bed',
      points: 4,
      occurrence_date: YESTERDAY,
    });
    expect(await stored(`pointClaims/${CLAIM}`)).toMatchObject({
      status: 'awarded',
      settledBy: SAM.member,
    });
    expect(await stored(`pointBalances/${EMMA}`)).toMatchObject({
      balance: 16,
      earned: 24,
      streakDays: 4,
      streakLastDay: TODAY,
    });
    expect(await stored(`pointEntries/chore_${CLAIM}_1`)).toMatchObject({
      memberId: EMMA,
      delta: 4,
      kind: 'chore',
      sourceId: CLAIM,
    });
    expect((await activityLines()).map((line) => [line['tool'], line['target']])).toEqual([
      ['review_chore', { kind: 'pointClaim', id: CLAIM }],
    ]);
  });

  it('send back unticks the chore, pays nothing, and logs the completion too', async () => {
    const answer = await reviewChore.run(
      adminDb(),
      sam,
      { claim_id: CLAIM, decision: 'send_back' },
      NOW,
    );
    expect(answer.status).toBe('sent_back');
    expect(await stored(`pointClaims/${CLAIM}`)).toMatchObject({ status: 'sentBack' });
    expect((await household().collection('taskCompletions').doc(CLAIM).get()).exists).toBe(false);
    expect(await stored(`pointBalances/${EMMA}`)).toMatchObject({ balance: 12 });
    expect((await activityLines()).map((line) => line['target'])).toEqual(
      expect.arrayContaining([
        { kind: 'pointClaim', id: CLAIM },
        { kind: 'taskCompletion', id: CLAIM },
      ]),
    );
  });

  it('refuses a claim already settled, and one that does not exist', async () => {
    await reviewChore.run(adminDb(), sam, { claim_id: CLAIM, decision: 'approve' }, NOW);
    await expect(
      reviewChore.run(adminDb(), sam, { claim_id: CLAIM, decision: 'send_back' }, NOW),
    ).rejects.toMatchObject({ kind: 'conflict', reason: 'alreadySettled' });
    await expect(
      reviewChore.run(adminDb(), sam, { claim_id: 'nope_2026-10-28', decision: 'approve' }, NOW),
    ).rejects.toMatchObject({ kind: 'notFound', reason: 'claimNotFound' });
    expect(await stored(`pointBalances/${EMMA}`)).toMatchObject({ balance: 16 });
  });

  it('refuses read-only and helper connections before anything moves', async () => {
    await expect(
      reviewChore.run(adminDb(), readOnly, { claim_id: CLAIM, decision: 'approve' }, NOW),
    ).rejects.toMatchObject({ kind: 'insufficientScope', scope: 'todos:write' });
    await expect(
      reviewChore.run(adminDb(), helper, { claim_id: CLAIM, decision: 'approve' }, NOW),
    ).rejects.toMatchObject({ kind: 'forbidden' });
    expect(await stored(`pointClaims/${CLAIM}`)).toMatchObject({ status: 'pending' });
  });

  it("the app's reviewChore callable still settles a claim the same way", async () => {
    const result = await reviewChoreCallable.run(
      callable(SAM.uid, { householdId: HOUSEHOLD, completionId: CLAIM, decision: 'approve' }),
    );
    expect(result).toEqual({ status: 'awarded' });
    expect(await stored(`pointBalances/${EMMA}`)).toMatchObject({ balance: 16 });
    await expect(
      reviewChoreCallable.run(
        callable(SAM.uid, { householdId: HOUSEHOLD, completionId: CLAIM, decision: 'sendBack' }),
      ),
    ).rejects.toMatchObject({ details: { reason: 'alreadySettled' } });
    await expect(
      reviewChoreCallable.run(
        callable(THANDI.uid, { householdId: HOUSEHOLD, completionId: CLAIM, decision: 'approve' }),
      ),
    ).rejects.toBeInstanceOf(HttpsError);
  });
});

describe('list_rewards, save_reward and delete_reward', () => {
  it('lists the shelf cheapest first', async () => {
    const answer = await listRewards.run(adminDb(), readOnly, {}, NOW);
    expect(answer.rewards).toEqual([
      { id: ICE_CREAM, title: 'Ice cream', cost: 5, icon: 'iceCream' },
      { id: MOVIE, title: 'Movie night', cost: 30, icon: 'movie' },
    ]);
  });

  it("adds a reward in the app's exact shape, in the caller's name", async () => {
    const answer = await saveReward.run(
      adminDb(),
      sam,
      saveReward.input.parse({ title: ' Park trip ', cost: 15 }),
      NOW,
    );
    expect(answer.saved).toBe('created');
    const reward = await stored(`rewards/${answer.reward.id}`);
    expect(Object.keys(reward).sort()).toEqual([...REWARD_KEYS].sort());
    expect(reward).toMatchObject({
      title: 'Park trip',
      cost: 15,
      icon: 'gift',
      createdBy: SAM.member,
    });
    expect(reward['createdAt']).toBeInstanceOf(Timestamp);
    expect((await activityLines())[0]).toMatchObject({
      tool: 'save_reward',
      target: { kind: 'reward', id: answer.reward.id },
    });
  });

  it('changes only the keys that move, and keeps who made it', async () => {
    const answer = await saveReward.run(
      adminDb(),
      sam,
      saveReward.input.parse({ reward_id: ICE_CREAM, cost: 6, title: 'Ice cream' }),
      NOW,
    );
    expect(answer).toMatchObject({ saved: 'updated', reward: { cost: 6, icon: 'iceCream' } });
    expect(await stored(`rewards/${ICE_CREAM}`)).toMatchObject({
      title: 'Ice cream',
      cost: 6,
      createdBy: 'm-pat',
    });
    const again = await saveReward.run(
      adminDb(),
      sam,
      saveReward.input.parse({ reward_id: ICE_CREAM, cost: 6 }),
      NOW,
    );
    expect(again.saved).toBe('unchanged');
    expect(await activityLines()).toHaveLength(1);
  });

  it('refuses a same-titled reward unless confirmed, a full shelf, and bad input', async () => {
    await expect(
      saveReward.run(adminDb(), sam, saveReward.input.parse({ title: 'ICE  cream', cost: 3 }), NOW),
    ).rejects.toMatchObject({ kind: 'conflict', reason: 'possible_duplicate' });
    const confirmed = await saveReward.run(
      adminDb(),
      sam,
      saveReward.input.parse({ title: 'Ice cream', cost: 3, confirm_duplicate: true }),
      NOW,
    );
    expect(confirmed.saved).toBe('created');
    await expect(
      saveReward.run(adminDb(), sam, saveReward.input.parse({ title: 'Park' }), NOW),
    ).rejects.toMatchObject({ reason: 'titleAndCostNeeded' });
    await expect(
      saveReward.run(adminDb(), sam, saveReward.input.parse({ reward_id: ICE_CREAM }), NOW),
    ).rejects.toMatchObject({ reason: 'nothingToChange' });
    await expect(
      saveReward.run(adminDb(), sam, saveReward.input.parse({ reward_id: 'nope', cost: 2 }), NOW),
    ).rejects.toMatchObject({ kind: 'notFound', reason: 'rewardNotFound' });
    for (const args of [
      { title: 'x'.repeat(61), cost: 1 },
      { title: 'Park', cost: 0 },
      { title: 'Park', cost: 10001 },
      { title: 'Park', cost: 2.5 },
      { title: 'Park', cost: 2, icon: 'rocket' },
      { title: 'Park', cost: 2, createdBy: 'm-pat' },
    ]) {
      expect(saveReward.input.safeParse(args).success, JSON.stringify(args)).toBe(false);
    }

    const batch = adminDb().batch();
    for (let index = 0; index < 98; index += 1) {
      batch.set(
        household()
          .collection('rewards')
          .doc(`filler-${String(index)}`),
        {
          title: `Filler ${String(index)}`,
          cost: 1,
          icon: 'gift',
          createdBy: 'm-pat',
          createdAt: Timestamp.now(),
        },
      );
    }
    await batch.commit();
    await expect(
      saveReward.run(adminDb(), sam, saveReward.input.parse({ title: 'One more', cost: 2 }), NOW),
    ).rejects.toMatchObject({ kind: 'conflict', reason: 'shelfFull' });
  });

  it('deletes a reward, refuses one that is gone, and needs todos:write', async () => {
    await expect(
      deleteReward.run(adminDb(), readOnly, { reward_id: ICE_CREAM }, NOW),
    ).rejects.toMatchObject({ kind: 'insufficientScope' });
    expect(await deleteReward.run(adminDb(), sam, { reward_id: ICE_CREAM }, NOW)).toEqual({
      deleted: true,
      reward_id: ICE_CREAM,
    });
    expect((await household().collection('rewards').doc(ICE_CREAM).get()).exists).toBe(false);
    await expect(
      deleteReward.run(adminDb(), sam, { reward_id: ICE_CREAM }, NOW),
    ).rejects.toMatchObject({ kind: 'notFound' });
  });

  it('answers through the MCP handler', async () => {
    const answer = (await toolCall('list_rewards', {})) as { rewards: unknown[] };
    expect(answer.rewards).toHaveLength(2);
  });
});

describe('request_reward', () => {
  const ask = { reward_id: ICE_CREAM, member_id: EMMA, confirm_duplicate: false };

  it('writes the four keys the app writes, which the trigger then settles as given', async () => {
    const answer = await requestReward.run(adminDb(), sam, ask, NOW);
    expect(answer).toMatchObject({
      status: 'requested',
      member_id: EMMA,
      first_name: 'Emma',
      reward: { id: ICE_CREAM, cost: 5 },
      balance_before: 12,
      balance_after: 7,
    });
    const request = await stored(`rewardRequests/${answer.request_id}`);
    expect(Object.keys(request).sort()).toEqual([...REWARD_REQUEST_KEYS].sort());
    expect(request).toMatchObject({ rewardId: ICE_CREAM, memberId: EMMA, requestedBy: SAM.member });
    expect((await activityLines())[0]).toMatchObject({
      tool: 'request_reward',
      target: { kind: 'rewardRequest', id: answer.request_id },
    });

    expect(await reserveReward(adminDb(), HOUSEHOLD, answer.request_id)).toBe('fulfilled');
    expect(await stored(`pointBalances/${EMMA}`)).toMatchObject({ balance: 7, spent: 13 });
  });

  it('refuses a balance that is short, and writes nothing', async () => {
    await expect(
      requestReward.run(adminDb(), sam, { ...ask, reward_id: MOVIE }, NOW),
    ).rejects.toMatchObject({ kind: 'conflict', reason: 'notEnoughStars' });
    await expect(
      requestReward.run(adminDb(), sam, { ...ask, member_id: LEO }, NOW),
    ).rejects.toMatchObject({ reason: 'notEnoughStars' });
    expect((await household().collection('rewardRequests').get()).size).toBe(1);
  });

  it('refuses the same ask twice in ten minutes unless confirmed', async () => {
    await requestReward.run(adminDb(), sam, ask, NOW);
    await expect(requestReward.run(adminDb(), sam, ask, NOW)).rejects.toMatchObject({
      kind: 'conflict',
      reason: 'possible_duplicate',
    });
    await requestReward.run(adminDb(), sam, { ...ask, confirm_duplicate: true }, NOW);
    expect((await household().collection('rewardRequests').get()).size).toBe(3);
  });

  it("refuses a grown-up, another household's child, and a reward not on the shelf", async () => {
    for (const member_id of [MIA, STRANGER, SAM.member]) {
      await expect(
        requestReward.run(adminDb(), sam, { ...ask, member_id }, NOW),
      ).rejects.toMatchObject({ reason: 'notAChild' });
    }
    await expect(
      requestReward.run(adminDb(), sam, { ...ask, reward_id: 'reward-gone' }, NOW),
    ).rejects.toMatchObject({ kind: 'notFound', reason: 'rewardNotFound' });
    await expect(requestReward.run(adminDb(), readOnly, ask, NOW)).rejects.toMatchObject({
      kind: 'insufficientScope',
    });
  });
});

describe('settle_reward_request', () => {
  it('given records it and moves no stars', async () => {
    const answer = await settleRewardRequestTool.run(
      adminDb(),
      sam,
      { request_id: WAITING_REQUEST, decision: 'given' },
      NOW,
    );
    expect(answer).toEqual({
      request_id: WAITING_REQUEST,
      status: 'fulfilled',
      member_id: EMMA,
      stars_returned: 0,
    });
    expect(await stored(`rewardRequests/${WAITING_REQUEST}`)).toMatchObject({
      status: 'fulfilled',
      settledBy: SAM.member,
    });
    expect(await stored(`pointBalances/${EMMA}`)).toMatchObject({ balance: 12 });
    expect((await activityLines())[0]).toMatchObject({
      tool: 'settle_reward_request',
      target: { kind: 'rewardRequest', id: WAITING_REQUEST },
    });
  });

  it('not now gives back exactly what the request took', async () => {
    const answer = await settleRewardRequestTool.run(
      adminDb(),
      sam,
      { request_id: WAITING_REQUEST, decision: 'not_now' },
      NOW,
    );
    expect(answer).toMatchObject({ status: 'declined', stars_returned: 8 });
    expect(await stored(`pointBalances/${EMMA}`)).toMatchObject({ balance: 20, spent: 0 });
    expect(await stored(`pointEntries/return_${WAITING_REQUEST}`)).toMatchObject({
      delta: 8,
      kind: 'rewardReturned',
      title: 'Sleepover',
    });
  });

  it('refuses a request already settled, one that does not exist, and a read-only connection', async () => {
    await settleRewardRequestTool.run(
      adminDb(),
      sam,
      { request_id: WAITING_REQUEST, decision: 'given' },
      NOW,
    );
    await expect(
      settleRewardRequestTool.run(
        adminDb(),
        sam,
        { request_id: WAITING_REQUEST, decision: 'not_now' },
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'conflict', reason: 'alreadySettled' });
    await expect(
      settleRewardRequestTool.run(adminDb(), sam, { request_id: 'nope', decision: 'given' }, NOW),
    ).rejects.toMatchObject({ kind: 'notFound', reason: 'requestNotFound' });
    await expect(
      settleRewardRequestTool.run(
        adminDb(),
        readOnly,
        { request_id: WAITING_REQUEST, decision: 'given' },
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'insufficientScope' });
    expect(await stored(`pointBalances/${EMMA}`)).toMatchObject({ balance: 12 });
  });

  it("the app's settleReward callable still settles a request the same way", async () => {
    const result = await settleRewardCallable.run(
      callable(SAM.uid, {
        householdId: HOUSEHOLD,
        requestId: WAITING_REQUEST,
        decision: 'decline',
      }),
    );
    expect(result).toEqual({ status: 'declined' });
    expect(await stored(`pointBalances/${EMMA}`)).toMatchObject({ balance: 20 });
    await expect(
      settleRewardCallable.run(
        callable(SAM.uid, {
          householdId: HOUSEHOLD,
          requestId: WAITING_REQUEST,
          decision: 'fulfil',
        }),
      ),
    ).rejects.toMatchObject({ details: { reason: 'alreadySettled' } });
  });
});

describe('list_kid_routines', () => {
  it("lists routines with steps, the day's parts, and each child's progress and stars", async () => {
    const answer = await listKidRoutines.run(adminDb(), readOnly, {}, NOW);
    expect(answer.date).toBe(TODAY);
    expect(answer.routines.map((routine) => routine.id)).toEqual([MORNING, BEDTIME]);
    const morning = answer.routines[0];
    expect(morning).toMatchObject({
      name: 'School morning',
      slot: 'morning',
      weekdays: [1, 2, 3, 4, 5],
      finish_by: '07:30',
      points: 3,
      on_date: true,
    });
    expect(morning?.steps[0]).toEqual({
      id: 's1',
      title: 'Brush teeth',
      picture: 'brush-teeth',
      note: null,
      parts: [],
    });
    expect(morning?.steps[1]?.parts.map((part) => [part.id, part.on_date])).toEqual([
      ['p1', true],
      ['p2', false],
    ]);
    expect(morning?.progress).toEqual([
      {
        member_id: EMMA,
        first_name: 'Emma',
        done_step_ids: ['s1'],
        done: 1,
        total: 2,
        finished: false,
        stars_awarded: 0,
      },
      {
        member_id: LEO,
        first_name: 'Leo',
        done_step_ids: ['s1', 's2'],
        done: 2,
        total: 2,
        finished: true,
        stars_awarded: 3,
      },
    ]);
  });

  it('on a day a routine does not run, it says so and shows no progress', async () => {
    const answer = await listKidRoutines.run(adminDb(), readOnly, { date: SATURDAY }, NOW);
    const morning = answer.routines.find((routine) => routine.id === MORNING);
    expect(morning).toMatchObject({ on_date: false, progress: [] });
  });

  it('is refused while the kidRoutines flag is off, and without todos:read', async () => {
    await adminDb()
      .collection('appConfig')
      .doc('flags')
      .set({ kidRoutines: false }, { merge: true });
    await expect(listKidRoutines.run(adminDb(), readOnly, {}, NOW)).rejects.toMatchObject({
      kind: 'forbidden',
      reason: 'kidRoutinesOff',
    });
    await expect(
      saveKidRoutine.run(
        adminDb(),
        sam,
        saveKidRoutine.input.parse({ routine_id: MORNING, points: 1 }),
        NOW,
      ),
    ).rejects.toMatchObject({ reason: 'kidRoutinesOff' });
    await expect(
      listKidRoutines.run(adminDb(), without('todos:read'), {}, NOW),
    ).rejects.toMatchObject({ kind: 'insufficientScope' });
  });

  it('answers through the MCP handler', async () => {
    const answer = (await toolCall('list_kid_routines', { date: TODAY })) as {
      routines: unknown[];
    };
    expect(answer.routines).toHaveLength(2);
  });
});

describe('save_kid_routine', () => {
  const create = {
    name: 'After school',
    slot: 'afternoon',
    kid_ids: [LEO, EMMA],
    steps: [
      { title: 'Shoes off', picture: 'shoes' },
      {
        title: 'Homework',
        note: 'Ten minutes',
        parts: [{ text: 'Reading book', weekdays: [2, 4] }],
      },
    ],
  };

  it("adds a routine in the app's exact shape, ids numbered the way the app numbers them", async () => {
    const answer = await saveKidRoutine.run(
      adminDb(),
      sam,
      saveKidRoutine.input.parse(create),
      NOW,
    );
    expect(answer.saved).toBe('created');
    const routine = await stored(`kidRoutines/${answer.routine.id}`);
    expect(Object.keys(routine).sort()).toEqual([...KID_ROUTINE_KEYS].sort());
    expect(routine).toMatchObject({
      name: 'After school',
      slot: 'afternoon',
      kidIds: [EMMA, LEO],
      firstDate: TODAY,
      recurrence: { frequency: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5], until: null },
      finishBy: null,
      points: 0,
      createdBy: SAM.member,
      steps: [
        { id: 's1', title: 'Shoes off', picture: 'shoes', parts: [] },
        {
          id: 's2',
          title: 'Homework',
          note: 'Ten minutes',
          parts: [{ id: 'p1', text: 'Reading book', weekdays: [2, 4] }],
        },
      ],
    });
    const steps = routine['steps'] as Record<string, unknown>[];
    for (const step of steps) {
      for (const key of Object.keys(step)) expect(KID_ROUTINE_STEP_KEYS).toContain(key);
    }
    expect(Object.keys(steps[0] ?? {})).not.toContain('note');
    const parts = steps[1]?.['parts'] as Record<string, unknown>[];
    for (const key of Object.keys(parts[0] ?? {})) expect(KID_ROUTINE_PART_KEYS).toContain(key);
    expect(routine['createdAt']).toBeInstanceOf(Timestamp);
    expect((await activityLines())[0]).toMatchObject({
      tool: 'save_kid_routine',
      target: { kind: 'kidRoutine', id: answer.routine.id },
    });
  });

  it("an edit writes only the keys that move; another build's key survives", async () => {
    const answer = await saveKidRoutine.run(
      adminDb(),
      sam,
      saveKidRoutine.input.parse({ routine_id: MORNING, name: 'Busy morning', finish_by: '07:45' }),
      NOW,
    );
    expect(answer).toMatchObject({
      saved: 'updated',
      routine: { name: 'Busy morning', finish_by: '07:45' },
    });
    expect(await stored(`kidRoutines/${MORNING}`)).toMatchObject({
      name: 'Busy morning',
      finishBy: 465,
      inOrder: true,
      createdBy: 'm-pat',
      points: 3,
    });
  });

  it("steps: a kept step keeps what is left out, a new one gets the app's next id, a missing one goes", async () => {
    await saveKidRoutine.run(
      adminDb(),
      sam,
      saveKidRoutine.input.parse({
        routine_id: MORNING,
        steps: [{ id: 's2', title: 'Pack your bag' }, { title: 'Shoes on' }],
      }),
      NOW,
    );
    const routine = await stored(`kidRoutines/${MORNING}`);
    expect(routine['steps']).toEqual([
      {
        id: 's2',
        title: 'Pack your bag',
        note: 'Check the list',
        parts: [
          { id: 'p1', text: 'Lunch box', weekdays: [] },
          { id: 'p2', text: 'Swimming bag', picture: 'swim', weekdays: [3] },
        ],
      },
      { id: 's3', title: 'Shoes on', parts: [] },
    ]);
    expect(routine['inOrder']).toBe(true);
  });

  it('a picture or note set to null is removed; parts given replace the old ones', async () => {
    await saveKidRoutine.run(
      adminDb(),
      sam,
      saveKidRoutine.input.parse({
        routine_id: MORNING,
        steps: [
          { id: 's1', title: 'Brush teeth', picture: null },
          {
            id: 's2',
            title: 'Pack bag',
            note: '',
            parts: [{ id: 'p2', text: 'Swim kit' }, { text: 'Hat' }],
          },
        ],
      }),
      NOW,
    );
    expect((await stored(`kidRoutines/${MORNING}`))['steps']).toEqual([
      { id: 's1', title: 'Brush teeth', parts: [] },
      {
        id: 's2',
        title: 'Pack bag',
        parts: [
          { id: 'p2', text: 'Swim kit', picture: 'swim', weekdays: [3] },
          { id: 'p3', text: 'Hat', weekdays: [] },
        ],
      },
    ]);
  });

  it('says unchanged, and writes nothing, when nothing moves', async () => {
    const answer = await saveKidRoutine.run(
      adminDb(),
      sam,
      saveKidRoutine.input.parse({ routine_id: MORNING, points: 3, weekdays: [5, 4, 3, 2, 1] }),
      NOW,
    );
    expect(answer.saved).toBe('unchanged');
    expect(await activityLines()).toHaveLength(0);
  });

  it('refuses grown-ups and strangers as kids, unknown ids, duplicates, and bad input', async () => {
    for (const kid of [MIA, STRANGER]) {
      await expect(
        saveKidRoutine.run(
          adminDb(),
          sam,
          saveKidRoutine.input.parse({ ...create, kid_ids: [EMMA, kid] }),
          NOW,
        ),
      ).rejects.toMatchObject({ reason: 'notAChild' });
    }
    await expect(
      saveKidRoutine.run(
        adminDb(),
        sam,
        saveKidRoutine.input.parse({ routine_id: MORNING, steps: [{ id: 's9', title: 'Hop' }] }),
        NOW,
      ),
    ).rejects.toMatchObject({ reason: 'unknownStep' });
    await expect(
      saveKidRoutine.run(
        adminDb(),
        sam,
        saveKidRoutine.input.parse({
          routine_id: MORNING,
          steps: [
            { id: 's1', title: 'A' },
            { id: 's1', title: 'B' },
          ],
        }),
        NOW,
      ),
    ).rejects.toMatchObject({ reason: 'repeatedId' });
    await expect(
      saveKidRoutine.run(
        adminDb(),
        sam,
        saveKidRoutine.input.parse({ routine_id: 'nope', points: 1 }),
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'notFound', reason: 'routineNotFound' });
    await expect(
      saveKidRoutine.run(
        adminDb(),
        sam,
        saveKidRoutine.input.parse({ ...create, name: 'school MORNING', slot: 'morning' }),
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'conflict', reason: 'possible_duplicate' });
    await expect(
      saveKidRoutine.run(adminDb(), sam, saveKidRoutine.input.parse({ name: 'X' }), NOW),
    ).rejects.toMatchObject({ reason: 'routineIncomplete' });
    await expect(
      saveKidRoutine.run(adminDb(), sam, saveKidRoutine.input.parse({ routine_id: MORNING }), NOW),
    ).rejects.toMatchObject({ reason: 'nothingToChange' });
    for (const args of [
      { ...create, points: 21 },
      { ...create, name: 'x'.repeat(41) },
      { ...create, kid_ids: [] },
      { ...create, weekdays: [] },
      { ...create, weekdays: [1, 1] },
      { ...create, steps: [] },
      { ...create, steps: Array.from({ length: 13 }, () => ({ title: 'Step' })) },
      { ...create, steps: [{ title: 'x'.repeat(41) }] },
      { ...create, steps: [{ title: 'Ok', picture: 'https://x.test/a.png' }] },
      { ...create, slot: 'lunch' },
      { ...create, createdBy: 'm-pat' },
    ]) {
      expect(saveKidRoutine.input.safeParse(args).success).toBe(false);
    }
  });
});

describe('delete_kid_routine', () => {
  it('deletes the routine and keeps the stars already given', async () => {
    expect(await deleteKidRoutine.run(adminDb(), sam, { routine_id: MORNING }, NOW)).toEqual({
      deleted: true,
      routine_id: MORNING,
    });
    expect((await household().collection('kidRoutines').doc(MORNING).get()).exists).toBe(false);
    expect(
      (await household().collection('kidRoutineAwards').doc(`${MORNING}_${LEO}_${TODAY}`).get())
        .exists,
    ).toBe(true);
    await expect(
      deleteKidRoutine.run(adminDb(), sam, { routine_id: MORNING }, NOW),
    ).rejects.toMatchObject({ kind: 'notFound' });
    await expect(
      deleteKidRoutine.run(adminDb(), readOnly, { routine_id: BEDTIME }, NOW),
    ).rejects.toMatchObject({ kind: 'insufficientScope' });
  });
});

describe('save_kid_routine keeps what it cannot or need not change', () => {
  it('never gives a new step the id of one just removed, so an old tick cannot mark it done', async () => {
    const answer = await saveKidRoutine.run(
      adminDb(),
      sam,
      saveKidRoutine.input.parse({
        routine_id: MORNING,
        steps: [{ id: 's1', title: 'Brush teeth' }, { title: 'Feed the dog' }],
      }),
      NOW,
    );
    expect(answer.routine.steps.map((step) => step.id)).toEqual(['s1', 's3']);
  });

  it('keeps parts this build cannot read when a step is renamed, and will not rewrite them', async () => {
    const unreadable = [{ id: 'p1', picture: 'swim', weekdays: [3] }];
    const ref = household().collection('kidRoutines').doc(MORNING);
    const steps = z.array(z.record(z.string(), z.unknown())).parse((await ref.get()).get('steps'));
    await ref.update({
      steps: steps.map((step) => (step['id'] === 's2' ? { ...step, parts: unreadable } : step)),
    });
    await saveKidRoutine.run(
      adminDb(),
      sam,
      saveKidRoutine.input.parse({
        routine_id: MORNING,
        steps: [
          { id: 's1', title: 'Brush teeth well' },
          { id: 's2', title: 'Pack bag' },
        ],
      }),
      NOW,
    );
    const after = z.array(z.record(z.string(), z.unknown())).parse((await ref.get()).get('steps'));
    expect(after.find((step) => step['id'] === 's2')?.['parts']).toEqual(unreadable);
    await expect(
      saveKidRoutine.run(
        adminDb(),
        sam,
        saveKidRoutine.input.parse({
          routine_id: MORNING,
          steps: [{ id: 's2', title: 'Pack bag', parts: [{ text: 'Lunch box' }] }],
        }),
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'conflict', reason: 'partsUnreadable' });
  });
});

describe('tick_kid_routine_steps after the routine moved', () => {
  it('unticks a day the routine no longer runs on, but never ticks one', async () => {
    await household()
      .collection('kidRoutines')
      .doc(MORNING)
      .update({ recurrence: { frequency: 'weekly', interval: 1, weekdays: [6], until: null } });
    await expect(
      tickKidRoutineSteps.run(
        adminDb(),
        sam,
        tickKidRoutineSteps.input.parse({
          routine_id: MORNING,
          member_id: EMMA,
          steps: ['s1'],
          done: false,
        }),
        NOW,
      ),
    ).resolves.toMatchObject({ done_step_ids: [] });
    await expect(
      tickKidRoutineSteps.run(
        adminDb(),
        sam,
        tickKidRoutineSteps.input.parse({
          routine_id: MORNING,
          member_id: EMMA,
          steps: ['s1'],
          done: true,
        }),
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'badRequest', reason: 'notAnOccurrence' });
  });
});

describe('tick_kid_routine_steps', () => {
  const tick = { routine_id: MORNING, member_id: EMMA, steps: ['s2'], done: true };

  it("writes the app's tick in the family member's name, and the award trigger pays it", async () => {
    const answer = await tickKidRoutineSteps.run(adminDb(), sam, tick, NOW);
    const tickId = `${MORNING}_${EMMA}_${TODAY}`;
    expect(answer).toEqual({
      tick_id: tickId,
      routine_id: MORNING,
      member_id: EMMA,
      date: TODAY,
      done_step_ids: ['s1', 's2'],
      done: 2,
      total: 2,
      finished: true,
      stars_for_finishing: 3,
    });
    const stored_ = await stored(`kidRoutineTicks/${tickId}`);
    expect(Object.keys(stored_).sort()).toEqual([...KID_ROUTINE_TICK_KEYS].sort());
    expect(stored_).toMatchObject({ updatedBy: SAM.member, occurrenceDate: TODAY });
    expect((await activityLines())[0]).toMatchObject({
      tool: 'tick_kid_routine_steps',
      target: { kind: 'kidRoutineTick', id: tickId },
    });
    expect(await reconcileRoutine(adminDb(), HOUSEHOLD, tickId, NOW)).toBe('awarded');
    expect(await stored(`pointBalances/${EMMA}`)).toMatchObject({ balance: 15 });
  });

  it('"all" with done false unticks every step, and a new day starts a new tick', async () => {
    const cleared = await tickKidRoutineSteps.run(
      adminDb(),
      sam,
      { ...tick, steps: 'all', done: false },
      NOW,
    );
    expect(cleared.done_step_ids).toEqual([]);
    const yesterday = await tickKidRoutineSteps.run(
      adminDb(),
      sam,
      { ...tick, steps: 'all', date: YESTERDAY },
      NOW,
    );
    expect(yesterday).toMatchObject({ tick_id: `${MORNING}_${EMMA}_${YESTERDAY}`, finished: true });
  });

  it('refuses the future, more than a week back, a day it does not run, and unknown steps', async () => {
    const refusals: [Record<string, unknown>, string][] = [
      [{ date: '2026-10-30' }, 'inTheFuture'],
      [{ date: '2026-10-21' }, 'tooLongAgo'],
      [{ date: '2026-10-25' }, 'notAnOccurrence'],
      [{ steps: ['s7'] }, 'unknownStep'],
      [{ member_id: MIA }, 'notAChild'],
      [{ member_id: STRANGER }, 'notAChild'],
      [{ routine_id: BEDTIME, member_id: LEO, steps: 'all' }, 'notNamed'],
      [{ routine_id: 'nope' }, 'routineNotFound'],
    ];
    for (const [change, reason] of refusals) {
      await expect(
        tickKidRoutineSteps.run(
          adminDb(),
          sam,
          tickKidRoutineSteps.input.parse({ ...tick, ...change }),
          NOW,
        ),
        reason,
      ).rejects.toMatchObject({ reason });
    }
    await expect(tickKidRoutineSteps.run(adminDb(), readOnly, tick, NOW)).rejects.toMatchObject({
      kind: 'insufficientScope',
    });
    expect(await stored(`kidRoutineTicks/${MORNING}_${EMMA}_${TODAY}`)).toMatchObject({
      doneStepIds: ['s1'],
      updatedBy: EMMA,
    });
    expect(await activityLines()).toHaveLength(0);
  });
});
