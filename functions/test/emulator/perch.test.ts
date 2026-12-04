import { randomBytes } from 'node:crypto';

import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { addDays, wallClockOf, weekdayOf } from '../../src/calendar_sync/zoned_time';
import { secretHash } from '../../src/perch/perch_documents';
import {
  type Household,
  addProfile,
  expectRefusal,
  household,
  joinAs,
  samsHousehold,
} from './account_data_fixture';
import { adminDb, callAs, clearFirestore, closeAdmin } from './emulator_harness';
import { eventually } from './product_analytics_fixture';

beforeEach(clearFirestore);
afterAll(closeAdmin);

interface KidDay {
  status: string;
  etag?: string;
  refreshAfterSeconds?: number;
  perch?: { name: string };
  child?: { name: string; color: string | null };
  today?: string;
  sleep?: { windDown: string; lightsOut: string; wake: string };
  routines?: {
    id: string;
    done: boolean;
    stars?: number;
    steps: { id: string; done: boolean }[];
  }[];
  chores?: { id: string; title: string; date: string; done: boolean; stars?: number }[];
  stars?: { balance: number; rewards: { id: string; cost: number }[]; waiting: string[] };
  events?: { date: string; title: string }[];
  meals?: { slots: { slot: string; title: string }[] };
}

const newSecret = (): string => randomBytes(32).toString('base64url');
const today = (): string => wallClockOf(new Date(), 'Africa/Johannesburg').date;

const dayOf = (secret: string, etag?: string): Promise<KidDay> =>
  callAs<KidDay>(null, 'getKidDay', { secret, ...(etag === undefined ? {} : { etag }) });

const tick = (secret: string, body: Record<string, unknown>): Promise<Record<string, unknown>> =>
  callAs(null, 'tickKidItem', { secret, ...body });

async function linkedPerch(h: Household, memberId: string): Promise<string> {
  const secret = newSecret();
  const { code } = await callAs<{ code: string }>(null, 'startPerchPairing', {
    secret,
    model: 'TOUCH_7',
  });
  await callAs(h.sam, 'claimPerchPairing', {
    householdId: h.householdId,
    code,
    memberId,
    name: 'Mia’s Perch',
  });
  return secret;
}

async function givenFamily(h: Household): Promise<{ mia: string; leo: string }> {
  const mia = await addProfile(h.householdId, 'Mia Parker', 'kid');
  const leo = await addProfile(h.householdId, 'Leo Parker', 'kid');
  const home = household(h.householdId);
  const date = today();
  const task = (title: string, assigneeIds: string[], points = 0): Record<string, unknown> => ({
    title,
    dueDate: date,
    recurrence: null,
    assigneeIds,
    routineId: null,
    points,
    createdBy: h.samMemberId,
  });
  await home
    .collection('tasks')
    .doc('bed')
    .set(task('Make your bed', [mia], 2));
  await home
    .collection('tasks')
    .doc('feed')
    .set(task('Feed the dog', [leo], 2));
  await home
    .collection('tasks')
    .doc('bins')
    .set(task('Bins', [h.samMemberId]));
  await home
    .collection('kidRoutines')
    .doc('morning')
    .set({
      name: 'Morning',
      slot: 'morning',
      kidIds: [mia, leo],
      firstDate: addDays(date, -30),
      recurrence: { frequency: 'daily', interval: 1, weekdays: [], until: null },
      finishBy: 450,
      points: 3,
      steps: [
        { id: 's1', title: 'Get dressed', picture: 'get-dressed', parts: [] },
        { id: 's2', title: 'Brush teeth', picture: 'brush-teeth', parts: [] },
      ],
      createdBy: h.samMemberId,
    });
  const event = (
    title: string,
    memberIds: string[],
    startMinute: number | null,
  ): Record<string, unknown> => ({
    title,
    date,
    startMinute,
    endMinute: startMinute === null ? null : startMinute + 60,
    recurrence: null,
    memberIds,
    createdBy: h.samMemberId,
  });
  await home
    .collection('events')
    .doc('swim')
    .set(event('Swimming', [mia], 900));
  await home
    .collection('events')
    .doc('soccer')
    .set(event('Soccer', [leo], 960));
  await home
    .collection('events')
    .doc('braai')
    .set(event('Family braai', [], null));
  await home
    .collection('meals')
    .doc('curry')
    .set({ name: 'Chicken curry', nameKey: 'chicken curry' });
  await home
    .collection('mealPlans')
    .doc(addDays(date, 1 - weekdayOf(date)))
    .set({ slots: { [`${String(weekdayOf(date))}_dinner`]: 'curry' } });
  await home
    .collection('rewards')
    .doc('movie')
    .set({ title: 'Movie night', cost: 5, icon: 'film' });
  await home.collection('pointBalances').doc(mia).set({ balance: 7 });
  await home.collection('pointBalances').doc(leo).set({ balance: 40 });
  return { mia, leo };
}

describe('a Perch pairs to one child and reads only that child’s day', () => {
  it('start → waiting → claim names the child → linked once → the child’s day', async () => {
    const h = await samsHousehold();
    const { mia } = await givenFamily(h);
    const secret = newSecret();
    const pairing = await callAs<{ code: string; pollSeconds: number }>(null, 'startPerchPairing', {
      secret,
    });
    expect(pairing.code).toMatch(/^[2-9A-HJKMNP-Z]{6}$/);
    const stored = await adminDb().doc(`perchPairings/${pairing.code}`).get();
    expect(stored.get('secretHash')).toBe(secretHash(secret));
    expect(JSON.stringify(stored.data())).not.toContain(secret);

    const poll = (): Promise<unknown> =>
      callAs(null, 'pollPerchPairing', { code: pairing.code, secret });
    expect(await poll()).toEqual({ status: 'waiting' });
    await callAs(h.sam, 'claimPerchPairing', {
      householdId: h.householdId,
      code: pairing.code.toLowerCase(),
      memberId: mia,
      name: 'Bedroom',
    });
    expect(await poll()).toEqual({ status: 'linked', childName: 'Mia' });
    expect(await poll()).toEqual({ status: 'expired' });

    const day = await dayOf(secret);
    expect(day).toMatchObject({
      status: 'linked',
      perch: { name: 'Bedroom' },
      child: { name: 'Mia' },
      today: today(),
      sleep: { windDown: '19:00', lightsOut: '19:30', wake: '06:30' },
    });
    expect(day.chores?.map((chore) => [chore.title, chore.stars])).toEqual([['Make your bed', 2]]);
    expect(day.routines?.map((routine) => [routine.id, routine.stars])).toEqual([['morning', 3]]);
    expect(day.events?.map((event) => event.title).sort()).toEqual(['Family braai', 'Swimming']);
    expect(day.meals?.slots).toEqual([{ slot: 'dinner', title: 'Chicken curry' }]);
    expect(day.stars).toEqual({
      balance: 7,
      rewards: [{ id: 'movie', title: 'Movie night', cost: 5, icon: 'film' }],
      waiting: [],
    });
  });

  it('never carries a sibling’s chores, stars, routines or events, or anyone’s member id', async () => {
    const h = await samsHousehold();
    const { mia, leo } = await givenFamily(h);
    const day = JSON.stringify(await dayOf(await linkedPerch(h, mia)));
    for (const leaked of ['Feed the dog', 'Soccer', 'Leo', leo, mia, h.samMemberId, 'Bins']) {
      expect(day).not.toContain(leaked);
    }
  });

  it('answers unchanged for the same etag, and a new day after a change', async () => {
    const h = await samsHousehold();
    const { mia } = await givenFamily(h);
    const secret = await linkedPerch(h, mia);
    const first = await dayOf(secret);
    expect(first.etag).toMatch(/^[0-9a-f]{32}$/);
    const again = await dayOf(secret, first.etag);
    expect(again).toEqual({
      status: 'unchanged',
      etag: first.etag,
      refreshAfterSeconds: first.refreshAfterSeconds,
    });
    await household(h.householdId).collection('pointBalances').doc(mia).set({ balance: 9 });
    const changed = await dayOf(secret, first.etag);
    expect(changed.status).toBe('linked');
    expect(changed.stars?.balance).toBe(9);
  });

  it('only a parent claims, only for a child, and a second Perch for the child replaces the first', async () => {
    const h = await samsHousehold();
    const { mia } = await givenFamily(h);
    const start = async (secret: string): Promise<string> =>
      (await callAs<{ code: string }>(null, 'startPerchPairing', { secret })).code;

    const helper = await joinAs(
      h.sam,
      h.householdId,
      await addProfile(h.householdId, 'Thandi', 'helper'),
    );
    await expectRefusal(
      callAs(helper, 'claimPerchPairing', {
        householdId: h.householdId,
        code: await start(newSecret()),
        memberId: mia,
        name: 'Bedroom',
      }),
      'notFamily',
    );
    await expectRefusal(
      callAs(h.sam, 'claimPerchPairing', {
        householdId: h.householdId,
        code: await start(newSecret()),
        memberId: h.samMemberId,
        name: 'Bedroom',
      }),
      'notAChild',
    );

    const first = await linkedPerch(h, mia);
    const second = await linkedPerch(h, mia);
    const firstCredential = await adminDb()
      .doc(`perchCredentials/${secretHash(first)}`)
      .get();
    expect(firstCredential.exists).toBe(false);
    expect((await dayOf(second)).status).toBe('linked');
    expect(await dayOf(first)).toEqual({ status: 'unlinked' });
    const perches = await household(h.householdId).collection('perches').get();
    expect(perches.size).toBe(1);
  });

  it('another household’s Perch cannot tick this household’s chores', async () => {
    const h = await samsHousehold();
    const { mia } = await givenFamily(h);
    const other = await samsHousehold();
    const otherKid = await addProfile(other.householdId, 'Ava', 'kid');
    const theirs = await linkedPerch(other, otherKid);
    await expectRefusal(
      tick(theirs, { kind: 'chore', id: 'bed', date: today(), done: true }),
      'itemNotFound',
    );
    const ours = await linkedPerch(h, mia);
    await expectRefusal(
      tick(ours, { kind: 'chore', id: 'feed', date: today(), done: true }),
      'itemNotFound',
    );
  });

  it('a chore ticked twice counts once, and its stars land once', async () => {
    const h = await samsHousehold();
    const { mia } = await givenFamily(h);
    const secret = await linkedPerch(h, mia);
    const body = { kind: 'chore', id: 'bed', date: today(), done: true, requestId: 'tick-0001' };
    expect(await tick(secret, body)).toEqual({ status: 'linked', done: true });
    expect(await tick(secret, body)).toEqual({ status: 'linked', done: true });
    const completion = await household(h.householdId)
      .collection('taskCompletions')
      .doc(`bed_${today()}`)
      .get();
    expect(completion.data()).toMatchObject({ completedBy: mia, completedFor: mia });
    const balance = await eventually(
      async () =>
        (await household(h.householdId).collection('pointBalances').doc(mia).get()).get(
          'balance',
        ) as number,
      (value) => value === 9,
    );
    expect(balance).toBe(9);
    expect((await dayOf(secret)).chores?.[0]?.done).toBe(true);
  });

  it('ticks routine steps for its own child only, and the last step earns the stars', async () => {
    const h = await samsHousehold();
    const { mia } = await givenFamily(h);
    const secret = await linkedPerch(h, mia);
    const body = { kind: 'routine', id: 'morning', date: today(), done: true };
    expect(await tick(secret, { ...body, step: 's1' })).toEqual({ status: 'linked', done: false });
    expect(await tick(secret, { ...body, step: 's2' })).toEqual({ status: 'linked', done: true });
    expect(await tick(secret, { ...body, step: 's2' })).toEqual({ status: 'linked', done: true });
    const tickId = `morning_${mia}_${today()}`;
    const award = await eventually(
      async () =>
        (await household(h.householdId).collection('kidRoutineAwards').doc(tickId).get()).data(),
      (value) => value?.['status'] === 'awarded',
    );
    expect(award).toMatchObject({ memberId: mia, points: 3 });
    const day = await dayOf(secret);
    expect(day.routines?.[0]?.done).toBe(true);
    await expectRefusal(tick(secret, { ...body, step: 'nope' }), 'itemNotFound');
    await expectRefusal(
      tick(secret, { ...body, date: addDays(today(), -8), step: 's1' }),
      'itemOutOfReach',
    );
  });

  it('asks for a reward once per request id, and the stars come off', async () => {
    const h = await samsHousehold();
    const { mia } = await givenFamily(h);
    const secret = await linkedPerch(h, mia);
    const ask = { secret, rewardId: 'movie', requestId: 'ask-000001' };
    expect(await callAs(null, 'askKidReward', ask)).toEqual({ status: 'asked' });
    expect(await callAs(null, 'askKidReward', ask)).toEqual({ status: 'asked' });
    const requests = await household(h.householdId).collection('rewardRequests').get();
    expect(requests.size).toBe(1);
    const day = await eventually(
      () => dayOf(secret),
      (value) => value.stars?.waiting.length === 1,
    );
    expect(day.stars).toMatchObject({ balance: 2, waiting: ['movie'] });
    await expectRefusal(
      callAs(null, 'askKidReward', { secret, rewardId: 'gone', requestId: 'ask-000002' }),
      'rewardNotFound',
    );
  });

  it('unlinks itself, and a removed child unlinks it on the next read', async () => {
    const h = await samsHousehold();
    const { mia, leo } = await givenFamily(h);
    const secret = await linkedPerch(h, mia);
    expect(await callAs(null, 'unlinkPerch', { secret })).toEqual({ status: 'unlinked' });
    expect(await dayOf(secret)).toEqual({ status: 'unlinked' });

    const leos = await linkedPerch(h, leo);
    await household(h.householdId).collection('members').doc(leo).delete();
    expect(await dayOf(leos)).toEqual({ status: 'unlinked' });
    expect(
      (
        await adminDb()
          .doc(`perchCredentials/${secretHash(leos)}`)
          .get()
      ).exists,
    ).toBe(false);
  });

  it('removing the child deletes their Perch and its credential at once', async () => {
    const h = await samsHousehold();
    const { mia } = await givenFamily(h);
    const secret = await linkedPerch(h, mia);
    await callAs(h.sam, 'removeMember', { householdId: h.householdId, memberId: mia });
    const credential = await adminDb()
      .doc(`perchCredentials/${secretHash(secret)}`)
      .get();
    expect(credential.exists).toBe(false);
    expect((await household(h.householdId).collection('perches').get()).size).toBe(0);
  });

  it('closing the household deletes its Perch credentials with it', async () => {
    const h = await samsHousehold();
    const { mia } = await givenFamily(h);
    const secret = await linkedPerch(h, mia);
    await callAs(h.sam, 'closeHousehold', { householdId: h.householdId, confirmation: 'CLOSE' });
    const credential = await adminDb()
      .doc(`perchCredentials/${secretHash(secret)}`)
      .get();
    expect(credential.exists).toBe(false);
    expect(await dayOf(secret)).toEqual({ status: 'unlinked' });
  });
});
