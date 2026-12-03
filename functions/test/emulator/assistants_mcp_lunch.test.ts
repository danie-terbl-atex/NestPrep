import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { Timestamp } from 'firebase-admin/firestore';
import {
  FieldPath as ClientFieldPath,
  deleteField,
  doc,
  increment,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { ASSISTANT_SCOPES } from '../../src/assistants/assistant_scopes';
import { ASSISTANT_ACTIVITY } from '../../src/assistants/connections/connection_documents';
import { getLunchWeek } from '../../src/assistants/mcp/tools/lunch/get_lunch_week';
import { listLunchItems } from '../../src/assistants/mcp/tools/lunch/list_lunch_items';
import {
  LUNCH_PACKED_KEYS,
  LUNCH_PICK_KEYS,
  LUNCH_PLAN_WRITTEN_KEYS,
} from '../../src/assistants/mcp/tools/lunch/lunch_documents';
import { markLunchPacked } from '../../src/assistants/mcp/tools/lunch/mark_lunch_packed';
import { setLunchSlots } from '../../src/assistants/mcp/tools/lunch/set_lunch_slots';
import { AssistantRefusal } from '../../src/assistants/principal';
import {
  EMMA,
  MIA,
  NOW,
  PAT,
  SAM,
  STRANGER,
  THANDI,
  acceptingOnly,
  bearer,
  exchange,
  modern,
  principalFor,
  rpc,
  type Reply,
} from './assistants_mcp_fixture';
import {
  BEN,
  LEO,
  MONDAY,
  NEXT_WEEK,
  ODD,
  WEEK,
  ZOE,
  givenTheLunchBoxes,
  household,
  lunch,
  pickOf,
} from './assistants_mcp_lunch_fixture';
import { PROJECT_ID, adminDb, clearFirestore } from './emulator_harness';

/**
 * The lunch tools against a real Firestore (assistants ADR-0007; lunch-box
 * ADR-0001, ADR-0006): the week and the library read with each child's
 * safety, compartments planned only when safe for the child — every unsafe
 * pick refusing the whole call — only the changed slot keys written, a box
 * packed once with the pantry moved as the app moves it, and the app, under
 * its own rules, still able to edit what the assistant wrote.
 */

const sam = principalFor(SAM);
const pat = principalFor(PAT);

async function refusalOf(call: Promise<unknown>): Promise<AssistantRefusal> {
  try {
    await call;
  } catch (error) {
    if (error instanceof AssistantRefusal) return error;
    throw error;
  }
  throw new Error('expected a refusal');
}

async function data(path: string): Promise<Record<string, unknown>> {
  return (
    (
      await household()
        .collection(path.split('/')[0] ?? '')
        .doc(path.split('/')[1] ?? '')
        .get()
    ).data() ?? {}
  );
}

async function activity(): Promise<{ tool: string; target: { kind: string; id: string } }[]> {
  const lines = await household().collection(ASSISTANT_ACTIVITY).get();
  return lines.docs.map((line) => ({
    tool: String(line.get('tool')),
    target: { kind: String(line.get('target.kind')), id: String(line.get('target.id')) },
  }));
}

beforeEach(async () => {
  await clearFirestore();
  await givenTheLunchBoxes();
});

describe('get_lunch_week', () => {
  it("reads a child's week: compartments, packed, what came home, and the pantry", async () => {
    await lunch('lunchPacked').doc(`${EMMA}_2026-10-27`).set({
      childId: EMMA,
      date: '2026-10-27',
      week: WEEK,
      itemIds: [],
      by: SAM.member,
      at: Timestamp.now(),
    });
    const week = await getLunchWeek.run(adminDb(), sam, { child_id: EMMA, week: WEEK }, NOW);
    expect(week.child).toEqual({ id: EMMA, first_name: 'Emma' });
    expect([week.week, week.monday, week.friday]).toEqual([WEEK, MONDAY, '2026-10-30']);
    expect(week.days.map((day) => [day.day, day.date, day.weekday, day.packed])).toEqual([
      [1, '2026-10-26', 'Monday', false],
      [2, '2026-10-27', 'Tuesday', true],
      [3, '2026-10-28', 'Wednesday', false],
      [4, '2026-10-29', 'Thursday', false],
      [5, '2026-10-30', 'Friday', false],
    ]);
    expect(week.days[3]?.slots).toEqual([
      {
        slot: 'main',
        item_id: 'wrap',
        name: 'Chicken wrap',
        safe_for_child: true,
        unsafe_reason: null,
        unsafe_allergen: null,
      },
      {
        slot: 'fruit',
        item_id: 'apple',
        name: 'Apple',
        safe_for_child: true,
        unsafe_reason: null,
        unsafe_allergen: null,
      },
      {
        slot: 'veg',
        item_id: 'carrots',
        name: 'Carrot sticks',
        safe_for_child: true,
        unsafe_reason: null,
        unsafe_allergen: null,
      },
    ]);
    expect(week.days[0]?.feedback).toEqual({
      verdict: 'left',
      items: [{ slot: 'main', verdict: 'left' }],
    });
    expect(week.days[3]?.feedback).toBeNull();
    expect(week.pantry).toEqual(
      expect.arrayContaining([
        { item_id: 'cheese', name: 'Cheese sandwich', portions: 0 },
        { item_id: 'apple', name: 'Apple', portions: 3 },
        { item_id: 'carrots', name: 'Carrot sticks', portions: 1 },
        { item_id: 'wrap', name: 'Chicken wrap', portions: null },
      ]),
    );
  });

  it('a box planned before an allergy was known reads as unsafe, naming only the allergen', async () => {
    const week = await getLunchWeek.run(adminDb(), sam, { child_id: EMMA, week: WEEK }, NOW);
    expect(week.days[0]?.slots[0]).toMatchObject({
      item_id: 'cheese',
      safe_for_child: false,
      unsafe_reason: 'allergen',
      unsafe_allergen: 'milk',
    });
    const text = JSON.stringify(week);
    expect(text).not.toMatch(/kiwi|severity|allerg(y|ies)"/i);
  });

  it('takes a day in the week, or no week for this one', async () => {
    const byDay = await getLunchWeek.run(
      adminDb(),
      sam,
      { child_id: EMMA, week: '2026-10-30' },
      NOW,
    );
    const thisWeek = await getLunchWeek.run(adminDb(), sam, { child_id: EMMA }, NOW);
    expect(byDay.week).toBe(WEEK);
    expect(thisWeek.week).toBe(WEEK);
  });

  it('an empty week is five empty days', async () => {
    const week = await getLunchWeek.run(adminDb(), sam, { child_id: BEN, week: NEXT_WEEK }, NOW);
    expect(week.days.every((day) => day.slots.length === 0 && !day.packed)).toBe(true);
    expect(week.pantry).toEqual([]);
  });

  it('refuses a member who is not a child, one from another household, and a week that does not exist', async () => {
    expect(
      (await refusalOf(getLunchWeek.run(adminDb(), sam, { child_id: SAM.member }, NOW))).reason,
    ).toBe('notAChild');
    expect(
      (await refusalOf(getLunchWeek.run(adminDb(), sam, { child_id: STRANGER }, NOW))).reason,
    ).toBe('notAChild');
    expect(
      (await refusalOf(getLunchWeek.run(adminDb(), sam, { child_id: EMMA, week: '2026-W60' }, NOW)))
        .reason,
    ).toBe('badWeek');
  });

  it('refuses a child whose allergies hold a code this server does not know', async () => {
    await household()
      .collection('familyProfiles')
      .doc(EMMA)
      .update({ 'allergies.mustard': { severity: 'severe' } });
    const refusal = await refusalOf(getLunchWeek.run(adminDb(), sam, { child_id: EMMA }, NOW));
    expect([refusal.kind, refusal.reason]).toEqual(['conflict', 'foodRulesUnreadable']);
  });

  it('refuses rather than reading food rules it cannot parse as none', async () => {
    const refusal = await refusalOf(getLunchWeek.run(adminDb(), sam, { child_id: ODD }, NOW));
    expect([refusal.kind, refusal.reason]).toEqual(['conflict', 'foodRulesUnreadable']);
  });
});

describe('list_lunch_items', () => {
  it('the library by compartment, put-away items left out, without a child no safety fields', async () => {
    const { items, favourites } = await listLunchItems.run(adminDb(), sam, {}, NOW);
    expect(items.map((item) => item.id)).toEqual([
      'cheese',
      'wrap',
      'recipe-r1',
      'apple',
      'banana',
      'kiwi',
      'carrots',
      'tomatoes',
      'crackers',
      'popcorn',
      'trail',
      'jelly',
      'mystery',
    ]);
    expect(items.find((item) => item.id === 'cheese')).toEqual({
      id: 'cheese',
      name: 'Cheese sandwich',
      slot: 'main',
      allergens: ['milk', 'wheat'],
      allergens_known: true,
      prep_ahead: false,
    });
    expect(items.find((item) => item.id === 'mystery')?.allergens_known).toBe(false);
    expect(favourites.map((favourite) => favourite.id).sort()).toEqual(['fav-emma', 'fav-mia']);
  });

  it('given a child: what they must avoid and what they dislike, and only their favourites', async () => {
    const { items, favourites } = await listLunchItems.run(adminDb(), sam, { child_id: EMMA }, NOW);
    const of = (id: string): (typeof items)[number] | undefined =>
      items.find((item) => item.id === id);
    expect(of('cheese')).toMatchObject({
      safe_for_child: false,
      unsafe_reason: 'allergen',
      unsafe_allergen: 'milk',
    });
    expect(of('kiwi')).toMatchObject({
      safe_for_child: false,
      unsafe_reason: 'other_allergy',
      unsafe_allergen: null,
    });
    expect(of('mystery')).toMatchObject({
      safe_for_child: false,
      unsafe_reason: 'allergens_unknown',
    });
    expect(of('tomatoes')).toMatchObject({ safe_for_child: true, disliked: true });
    expect(of('apple')).toMatchObject({ safe_for_child: true, disliked: false });
    expect(favourites).toEqual([
      {
        id: 'fav-emma',
        child_id: EMMA,
        name: 'The usual',
        picks: [
          { slot: 'main', item_id: 'wrap', name: 'Chicken wrap' },
          { slot: 'fruit', item_id: 'apple', name: 'Apple' },
        ],
        safe_for_child: true,
        unsafe_reason: null,
        unsafe_allergen: null,
      },
    ]);
  });

  it('without allergies, says an item is unsafe but never why', async () => {
    const noAllergies = principalFor(
      SAM,
      ASSISTANT_SCOPES.filter((scope) => scope !== 'allergies:read'),
    );
    const { items, favourites } = await listLunchItems.run(
      adminDb(),
      noAllergies,
      { child_id: MIA },
      NOW,
    );
    for (const item of [...items, ...favourites]) {
      expect(item).toMatchObject({ unsafe_reason: null, unsafe_allergen: null });
    }
    expect(items.find((item) => item.id === 'trail')?.safe_for_child).toBe(false);
    const week = await getLunchWeek.run(
      adminDb(),
      noAllergies,
      { child_id: EMMA, week: WEEK },
      NOW,
    );
    for (const slot of week.days.flatMap((day) => day.slots)) {
      expect(slot).toMatchObject({ unsafe_reason: null, unsafe_allergen: null });
    }
    const refusal = await refusalOf(
      setLunchSlots.run(
        adminDb(),
        noAllergies,
        { child_id: EMMA, week: WEEK, picks: [{ day: 3, slot: 'main', item_id: 'cheese' }] },
        NOW,
      ),
    );
    expect([refusal.kind, refusal.reason]).toEqual(['conflict', 'notSafeForChild']);
    expect(refusal.message).not.toMatch(/milk|allerg|nut/i);
  });

  it('a nut-free school rules both nuts out, and a favourite holding one is flagged', async () => {
    const { items, favourites } = await listLunchItems.run(adminDb(), sam, { child_id: MIA }, NOW);
    const of = (id: string): (typeof items)[number] | undefined =>
      items.find((item) => item.id === id);
    expect(of('trail')?.unsafe_allergen).toBe('treeNut');
    expect(of('crackers')?.unsafe_allergen).toBe('peanut');
    expect(of('cheese')?.safe_for_child).toBe(true);
    expect(favourites[0]).toMatchObject({
      id: 'fav-mia',
      safe_for_child: false,
      unsafe_allergen: 'treeNut',
    });
  });

  it('filters by compartment', async () => {
    const { items } = await listLunchItems.run(adminDb(), sam, { slot: 'treat' }, NOW);
    expect(items.map((item) => item.id)).toEqual(['jelly', 'mystery']);
  });

  it('refuses a child id from another household', async () => {
    expect(
      (await refusalOf(listLunchItems.run(adminDb(), sam, { child_id: STRANGER }, NOW))).reason,
    ).toBe('notAChild');
  });
});

describe('set_lunch_slots', () => {
  it("starts a plan in the app's shape, with picks copied from the library, and logs it", async () => {
    const answer = await setLunchSlots.run(
      adminDb(),
      pat,
      {
        child_id: BEN,
        week: NEXT_WEEK,
        picks: [
          { day: 1, slot: 'main', item_id: 'recipe-r1' },
          { day: 1, slot: 'treat', item_id: 'mystery' },
        ],
      },
      NOW,
    );
    const stored = await data(`lunchPlans/${BEN}_${NEXT_WEEK}`);
    expect(Object.keys(stored).sort()).toEqual([...LUNCH_PLAN_WRITTEN_KEYS].sort());
    expect(stored).toEqual({
      childId: BEN,
      week: NEXT_WEEK,
      weekStart: '2026-11-02',
      slots: {
        '1_main': pickOf('recipe-r1'),
        '1_treat': { itemId: 'mystery', name: 'Mystery treat', allergens: [] },
      },
    });
    const slots = stored['slots'] as Record<string, Record<string, unknown>>;
    expect(Object.keys(slots['1_main'] ?? {}).sort()).toEqual([...LUNCH_PICK_KEYS].sort());
    expect(
      answer.changed.map((change) => [
        change.day,
        change.date,
        change.slot,
        change.before,
        change.after,
      ]),
    ).toEqual([
      [1, '2026-11-02', 'main', null, { item_id: 'recipe-r1', name: 'Rice salad' }],
      [1, '2026-11-02', 'treat', null, { item_id: 'mystery', name: 'Mystery treat' }],
    ]);
    expect(answer.replaced).toEqual([]);
    expect(await activity()).toEqual([
      { tool: 'set_lunch_slots', target: { kind: 'lunchPlan', id: `${BEN}_${NEXT_WEEK}` } },
    ]);
  });

  it('writes only the slots it changes: feedback and every other slot survive, and an overwrite is reported', async () => {
    const answer = await setLunchSlots.run(
      adminDb(),
      sam,
      {
        child_id: EMMA,
        week: WEEK,
        picks: [
          { day: 4, slot: 'fruit', item_id: 'banana' },
          { day: 5, slot: 'snack', item_id: 'popcorn' },
          { day: 4, slot: 'veg', item_id: 'carrots' },
        ],
      },
      NOW,
    );
    const stored = await data(`lunchPlans/${EMMA}_${WEEK}`);
    expect(stored['feedback']).toMatchObject({ '1': { verdict: 'left', by: SAM.member } });
    expect(stored['slots']).toEqual({
      '1_main': pickOf('cheese'),
      '2_snack': pickOf('popcorn'),
      '4_main': pickOf('wrap'),
      '4_fruit': pickOf('banana'),
      '4_veg': pickOf('carrots'),
      '5_snack': pickOf('popcorn'),
    });
    expect(answer.replaced).toEqual([
      { day: 4, date: '2026-10-29', slot: 'fruit', item_id: 'apple', name: 'Apple' },
    ]);
    expect(answer.unchanged).toEqual([{ day: 4, slot: 'veg' }]);
  });

  it('empties a compartment with null, and says what it took out', async () => {
    const answer = await setLunchSlots.run(
      adminDb(),
      sam,
      { child_id: EMMA, week: WEEK, picks: [{ day: 2, slot: 'snack', item_id: null }] },
      NOW,
    );
    expect((await data(`lunchPlans/${EMMA}_${WEEK}`))['slots']).not.toHaveProperty('2_snack');
    expect(answer.replaced).toEqual([
      { day: 2, date: '2026-10-27', slot: 'snack', item_id: 'popcorn', name: 'Popcorn' },
    ]);
  });

  it('the same picks again write nothing and log nothing', async () => {
    const answer = await setLunchSlots.run(
      adminDb(),
      sam,
      { child_id: EMMA, week: WEEK, picks: [{ day: 4, slot: 'main', item_id: 'wrap' }] },
      NOW,
    );
    expect(answer.changed).toEqual([]);
    expect(await activity()).toEqual([]);
  });

  it('a go-to box fills whole days, from the library as it is now, emptying what it leaves empty', async () => {
    await lunch('lunchItems').doc('wrap').update({ name: 'Chicken wrap (wholewheat)' });
    const answer = await setLunchSlots.run(
      adminDb(),
      sam,
      { child_id: EMMA, week: WEEK, favourite_id: 'fav-emma', days: [3, 2] },
      NOW,
    );
    const slots = (await data(`lunchPlans/${EMMA}_${WEEK}`))['slots'];
    expect(slots).toMatchObject({
      '2_main': { itemId: 'wrap', name: 'Chicken wrap (wholewheat)', allergens: ['wheat'] },
      '2_fruit': pickOf('apple'),
      '3_main': { itemId: 'wrap', name: 'Chicken wrap (wholewheat)' },
      '3_fruit': pickOf('apple'),
    });
    expect(slots).not.toHaveProperty('2_snack');
    expect(answer.replaced).toEqual([
      { day: 2, date: '2026-10-27', slot: 'snack', item_id: 'popcorn', name: 'Popcorn' },
    ]);
  });

  describe('child safety: the whole call is refused and nothing is written', () => {
    async function refusedFor(
      childId: string,
      itemId: string,
      slot: 'main' | 'fruit' | 'snack' | 'treat',
    ): Promise<string> {
      const before = (await lunch('lunchPlans').get()).docs.map((plan) => plan.data());
      const refusal = await refusalOf(
        setLunchSlots.run(
          adminDb(),
          sam,
          {
            child_id: childId,
            week: WEEK,
            picks: [
              { day: 3, slot: 'veg', item_id: 'carrots' },
              { day: 3, slot, item_id: itemId },
            ],
          },
          NOW,
        ),
      );
      expect([refusal.kind, refusal.reason]).toEqual(['conflict', 'notSafeForChild']);
      expect((await lunch('lunchPlans').get()).docs.map((plan) => plan.data())).toEqual(before);
      expect(await activity()).toEqual([]);
      return refusal.message;
    }

    it('an allergen the child has, named, and nothing else about them', async () => {
      const message = await refusedFor(EMMA, 'cheese', 'main');
      expect(message).toBe(
        '"Cheese sandwich" may contain milk, which must stay out of Emma\'s lunch box. Nothing was changed.',
      );
      expect(message).not.toMatch(/kiwi|mild/i);
    });

    it('a peanut allergy keeps tree nuts out too', async () => {
      expect(await refusedFor(LEO, 'trail', 'snack')).toMatch(/"Trail mix" may contain tree nuts/);
    });

    it('a nut-free school keeps peanuts out of a child with no allergy', async () => {
      expect(await refusedFor(MIA, 'crackers', 'snack')).toMatch(
        /"Peanut crackers" may contain peanut/,
      );
    });

    it('a nutFree diet does the same', async () => {
      expect(await refusedFor(ZOE, 'trail', 'snack')).toMatch(/tree nuts/);
    });

    it('a free-text allergy, without repeating it', async () => {
      const message = await refusedFor(EMMA, 'kiwi', 'fruit');
      expect(message).toBe('"Kiwi slices" matches one of Emma\'s allergies. Nothing was changed.');
    });

    it('allergens nobody recorded, for a child with any allergy', async () => {
      expect(await refusedFor(EMMA, 'mystery', 'treat')).toMatch(
        /cannot tell which allergens "Mystery treat"/,
      );
    });

    it('a go-to box holding something unsafe', async () => {
      const refusal = await refusalOf(
        setLunchSlots.run(
          adminDb(),
          sam,
          { child_id: MIA, week: WEEK, favourite_id: 'fav-mia', days: [1] },
          NOW,
        ),
      );
      expect(refusal.reason).toBe('notSafeForChild');
      expect((await lunch('lunchPlans').doc(`${MIA}_${WEEK}`).get()).exists).toBe(false);
    });

    it('re-checked against the profile as it is at the write, not as it was read earlier', async () => {
      await household()
        .collection('familyProfiles')
        .doc(BEN)
        .update({ allergies: { egg: {} } });
      await lunch('lunchItems')
        .doc('jelly')
        .update({ allergens: ['egg'] });
      expect(await refusedFor(BEN, 'jelly', 'treat')).toMatch(/may contain egg/);
    });
  });

  describe('refused before anything is written', () => {
    const cases: [string, Record<string, unknown>, string][] = [
      [
        'an item in the wrong compartment',
        { picks: [{ day: 1, slot: 'fruit', item_id: 'wrap' }] },
        'wrongSlot',
      ],
      ['a put-away item', { picks: [{ day: 1, slot: 'treat', item_id: 'old' }] }, 'itemPutAway'],
      [
        'an item that does not exist',
        { picks: [{ day: 1, slot: 'fruit', item_id: 'nope' }] },
        'itemNotFound',
      ],
      [
        "another household's item",
        { picks: [{ day: 1, slot: 'fruit', item_id: 'foreign' }] },
        'itemNotFound',
      ],
      [
        'a compartment named twice',
        {
          picks: [
            { day: 1, slot: 'fruit', item_id: 'apple' },
            { day: 1, slot: 'fruit', item_id: 'banana' },
          ],
        },
        'duplicatePick',
      ],
      [
        'picks and a favourite together',
        {
          picks: [{ day: 1, slot: 'fruit', item_id: 'apple' }],
          favourite_id: 'fav-emma',
          days: [1],
        },
        'picksOrFavourite',
      ],
      ['neither', {}, 'picksOrFavourite'],
      ['a favourite without days', { favourite_id: 'fav-emma' }, 'daysWithFavourite'],
      ["another child's favourite", { favourite_id: 'fav-mia', days: [1] }, 'favouriteNotFound'],
      [
        'a week that does not exist',
        { week: '2026-W54', picks: [{ day: 1, slot: 'fruit', item_id: 'apple' }] },
        'badWeek',
      ],
    ];
    for (const [label, args, reason] of cases) {
      it(label, async () => {
        const refusal = await refusalOf(
          setLunchSlots.run(
            adminDb(),
            sam,
            setLunchSlots.input.parse({ child_id: EMMA, week: WEEK, ...args }),
            NOW,
          ),
        );
        expect(refusal.reason).toBe(reason);
        expect(await activity()).toEqual([]);
      });
    }

    it('a member who is not a child, or a child of another household', async () => {
      for (const childId of [SAM.member, STRANGER]) {
        const refusal = await refusalOf(
          setLunchSlots.run(
            adminDb(),
            sam,
            { child_id: childId, week: WEEK, picks: [{ day: 1, slot: 'fruit', item_id: 'apple' }] },
            NOW,
          ),
        );
        expect(refusal.reason).toBe('notAChild');
      }
      expect((await lunch('lunchPlans').get()).size).toBe(1);
    });

    it('a day outside Monday to Friday, or a slot that is not one, never reaches the tool', () => {
      for (const pick of [
        { day: 6, slot: 'fruit', item_id: 'apple' },
        { day: 1, slot: 'drink', item_id: 'apple' },
      ]) {
        expect(setLunchSlots.input.safeParse({ child_id: EMMA, picks: [pick] }).success).toBe(
          false,
        );
      }
    });

    it('a helper, whatever her lunch grant', async () => {
      await household().update({ [`access.${THANDI.uid}.lunch`]: 'edit' });
      const refusal = await refusalOf(
        setLunchSlots.run(
          adminDb(),
          principalFor(THANDI),
          { child_id: EMMA, week: WEEK, picks: [{ day: 1, slot: 'fruit', item_id: 'apple' }] },
          NOW,
        ),
      );
      expect(refusal.reason).toBe('familyOnly');
    });

    it('a connection with lunch:read only', async () => {
      const refusal = await refusalOf(
        setLunchSlots.run(
          adminDb(),
          principalFor(SAM, ['household:read', 'lunch:read']),
          { child_id: EMMA, week: WEEK, picks: [{ day: 1, slot: 'fruit', item_id: 'apple' }] },
          NOW,
        ),
      );
      expect([refusal.kind, refusal.scope]).toEqual(['insufficientScope', 'lunch:write']);
    });
  });
});

describe('mark_lunch_packed', () => {
  it("records the box and takes one of each thing the pantry holds, as the app's batch does", async () => {
    const answer = await markLunchPacked.run(
      adminDb(),
      sam,
      { child_id: EMMA, date: '2026-10-29' },
      NOW,
    );
    expect(answer).toEqual({
      packed_id: `${EMMA}_2026-10-29`,
      child_id: EMMA,
      date: '2026-10-29',
      week: WEEK,
      already_packed: false,
      taken_from_pantry: [
        { item_id: 'apple', name: 'Apple', portions_left: 2 },
        { item_id: 'carrots', name: 'Carrot sticks', portions_left: 0 },
      ],
      not_from_pantry: [{ item_id: 'wrap', name: 'Chicken wrap' }],
    });
    const packed = await data(`lunchPacked/${EMMA}_2026-10-29`);
    expect(Object.keys(packed).sort()).toEqual([...LUNCH_PACKED_KEYS].sort());
    expect(packed).toMatchObject({
      childId: EMMA,
      date: '2026-10-29',
      week: WEEK,
      itemIds: ['apple', 'carrots'],
      by: SAM.member,
    });
    expect(packed['at']).toBeInstanceOf(Timestamp);
    expect(await data('lunchPantry/apple')).toMatchObject({ portions: 2, updatedBy: SAM.member });
    expect(await data('lunchPantry/carrots')).toMatchObject({ portions: 0 });
    expect(await data('lunchPantry/popcorn')).toMatchObject({ portions: 2 });
    expect(await activity()).toEqual([
      { tool: 'mark_lunch_packed', target: { kind: 'lunchPacked', id: `${EMMA}_2026-10-29` } },
    ]);
  });

  it('a box already packed is left alone: nothing taken twice, nothing logged', async () => {
    await markLunchPacked.run(adminDb(), sam, { child_id: EMMA, date: '2026-10-29' }, NOW);
    const again = await markLunchPacked.run(
      adminDb(),
      pat,
      { child_id: EMMA, date: '2026-10-29' },
      NOW,
    );
    expect(again.already_packed).toBe(true);
    expect(again.taken_from_pantry).toEqual([]);
    expect(await data('lunchPantry/apple')).toMatchObject({ portions: 2 });
    expect((await data(`lunchPacked/${EMMA}_2026-10-29`))['by']).toBe(SAM.member);
    expect(await activity()).toHaveLength(1);
  });

  it('takes no more of one item than the pantry holds, and nothing from a used-up entry', async () => {
    await lunch('lunchPlans')
      .doc(`${BEN}_${WEEK}`)
      .set({
        childId: BEN,
        week: WEEK,
        weekStart: MONDAY,
        slots: {
          '3_main': pickOf('cheese'),
          '3_fruit': pickOf('carrots'),
          '3_veg': pickOf('carrots'),
        },
      });
    const answer = await markLunchPacked.run(
      adminDb(),
      sam,
      { child_id: BEN, date: '2026-10-28' },
      NOW,
    );
    expect(answer.taken_from_pantry).toEqual([
      { item_id: 'carrots', name: 'Carrot sticks', portions_left: 0 },
    ]);
    expect(answer.not_from_pantry.map((line) => line.item_id)).toEqual(['cheese', 'carrots']);
    expect(await data('lunchPantry/carrots')).toMatchObject({ portions: 0 });
    expect(await data('lunchPantry/cheese')).toMatchObject({ portions: 0 });
  });

  it('a day of last week counts under that week', async () => {
    await lunch('lunchPlans')
      .doc(`${BEN}_2026-W43`)
      .set({
        childId: BEN,
        week: '2026-W43',
        weekStart: '2026-10-19',
        slots: { '5_snack': pickOf('popcorn') },
      });
    const answer = await markLunchPacked.run(
      adminDb(),
      sam,
      { child_id: BEN, date: '2026-10-23' },
      NOW,
    );
    expect(answer.week).toBe('2026-W43');
    expect(await data('lunchPantry/popcorn')).toMatchObject({ portions: 1 });
  });

  const refused: [string, string, string][] = [
    ['a weekend', '2026-10-25', 'notASchoolDay'],
    ['a day still to come', '2026-10-30', 'notYet'],
    ['more than a week ago', '2026-10-21', 'tooLongAgo'],
    ['an empty box', '2026-10-28', 'emptyBox'],
  ];
  for (const [label, date, reason] of refused) {
    it(`refuses ${label}, and writes nothing`, async () => {
      const refusal = await refusalOf(
        markLunchPacked.run(adminDb(), sam, { child_id: EMMA, date }, NOW),
      );
      expect(refusal.reason).toBe(reason);
      expect((await lunch('lunchPacked').get()).size).toBe(0);
      expect(await data('lunchPantry/apple')).toMatchObject({ portions: 3 });
    });
  }

  it('refuses a member who is not a child, and one from another household', async () => {
    for (const childId of [SAM.member, STRANGER]) {
      expect(
        (
          await refusalOf(
            markLunchPacked.run(adminDb(), sam, { child_id: childId, date: '2026-10-29' }, NOW),
          )
        ).reason,
      ).toBe('notAChild');
    }
  });
});

describe('through the MCP handler', () => {
  async function call(
    name: string,
    args: Record<string, unknown>,
    scopes = principalFor(SAM).scopes,
  ): Promise<Reply> {
    const request = modern('tools/call', { name, arguments: args });
    return exchange(acceptingOnly('t', principalFor(SAM, scopes)), {
      body: request.body,
      headers: { ...request.headers, ...bearer('t') },
    });
  }

  it('get_lunch_week and list_lunch_items answer as structured content', async () => {
    for (const [name, args] of [
      ['get_lunch_week', { child_id: EMMA }],
      ['list_lunch_items', { child_id: EMMA }],
    ] as const) {
      const result = rpc(await call(name, args)).result as {
        isError?: boolean;
        structuredContent: object;
      };
      expect(result.isError).toBeUndefined();
      expect(result.structuredContent).toBeTypeOf('object');
    }
  });

  it('set_lunch_slots refuses an unsafe pick as a tool error the assistant can pass on', async () => {
    const result = rpc(
      await call('set_lunch_slots', {
        child_id: EMMA,
        picks: [{ day: 1, slot: 'main', item_id: 'cheese' }],
      }),
    ).result as { isError: boolean; content: { text: string }[] };
    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toMatch(/may contain milk/);
  });

  it('mark_lunch_packed packs through the handler', async () => {
    const result = rpc(await call('mark_lunch_packed', { child_id: EMMA, date: '2026-10-29' }))
      .result as {
      structuredContent: { already_packed: boolean };
    };
    expect(result.structuredContent.already_packed).toBe(false);
  });

  for (const [name, args] of [
    ['set_lunch_slots', { child_id: EMMA, picks: [{ day: 1, slot: 'fruit', item_id: 'apple' }] }],
    ['mark_lunch_packed', { child_id: EMMA, date: '2026-10-29' }],
  ] as const) {
    it(`${name} with lunch:read only: 403 insufficient_scope naming lunch:write`, async () => {
      const reply = await call(name, args, ['household:read', 'lunch:read']);
      expect(reply.status).toBe(403);
      expect(reply.headers['www-authenticate']).toMatch(/insufficient_scope", scope="lunch:write"/);
    });
  }

  it('get_lunch_week without lunch:read: 403 naming it', async () => {
    const reply = await call('get_lunch_week', { child_id: EMMA }, ['household:read']);
    expect(reply.status).toBe(403);
    expect(reply.headers['www-authenticate']).toMatch(/scope="lunch:read"/);
  });
});

describe('the app, under its own rules, can still edit what the assistant wrote', () => {
  let rules: RulesTestEnvironment;

  beforeAll(async () => {
    const [host, port] = (process.env['FIRESTORE_EMULATOR_HOST'] ?? '127.0.0.1:8080').split(':');
    rules = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules: readFileSync(join(__dirname, '..', '..', '..', 'firestore.rules'), 'utf8'),
        host: host ?? '127.0.0.1',
        port: Number(port),
      },
    });
  });

  afterAll(async () => {
    await rules.cleanup();
  });

  it("Pat changes a slot and marks what came home on an assistant's new plan", async () => {
    await setLunchSlots.run(
      adminDb(),
      sam,
      { child_id: BEN, week: NEXT_WEEK, picks: [{ day: 1, slot: 'main', item_id: 'wrap' }] },
      NOW,
    );
    const app = rules.authenticatedContext(PAT.uid).firestore();
    const plan = doc(app, `households/h-oak/lunchPlans/${BEN}_${NEXT_WEEK}`);
    await assertSucceeds(
      setDoc(
        plan,
        {
          childId: BEN,
          week: NEXT_WEEK,
          weekStart: '2026-11-02',
          slots: { '1_fruit': pickOf('apple'), '1_main': deleteField() },
        },
        {
          mergeFields: [
            new ClientFieldPath('childId'),
            new ClientFieldPath('week'),
            new ClientFieldPath('weekStart'),
            new ClientFieldPath('slots', '1_fruit'),
            new ClientFieldPath('slots', '1_main'),
          ],
        },
      ),
    );
    await assertSucceeds(
      setDoc(
        plan,
        {
          childId: BEN,
          week: NEXT_WEEK,
          weekStart: '2026-11-02',
          feedback: { '1': { verdict: 'ate', items: {}, by: PAT.member, at: serverTimestamp() } },
        },
        {
          mergeFields: [
            new ClientFieldPath('childId'),
            new ClientFieldPath('week'),
            new ClientFieldPath('weekStart'),
            new ClientFieldPath('feedback', '1'),
          ],
        },
      ),
    );
  });

  it('Pat undoes a box the assistant packed, giving the portions back', async () => {
    await markLunchPacked.run(adminDb(), sam, { child_id: EMMA, date: '2026-10-29' }, NOW);
    const app = rules.authenticatedContext(PAT.uid).firestore();
    const batch = writeBatch(app);
    batch.delete(doc(app, `households/h-oak/lunchPacked/${EMMA}_2026-10-29`));
    for (const itemId of ['apple', 'carrots']) {
      batch.update(doc(app, `households/h-oak/lunchPantry/${itemId}`), {
        portions: increment(1),
        updatedBy: PAT.member,
        updatedAt: serverTimestamp(),
      });
    }
    await assertSucceeds(batch.commit());
    expect(await data('lunchPantry/apple')).toMatchObject({ portions: 3 });
  });
});
