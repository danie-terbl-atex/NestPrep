import {
  Timestamp,
  type CollectionReference,
  type DocumentReference,
} from 'firebase-admin/firestore';

import {
  EMMA,
  HOUSEHOLD,
  MIA,
  OTHER_HOUSEHOLD,
  SAM,
  givenTheOakStreetNest,
} from './assistants_mcp_fixture';
import { adminDb } from './emulator_harness';

/**
 * The Oak Street Nest's lunch boxes for the assistant tools (assistants
 * ADR-0007, lunch-box ADR-0001, ADR-0006), on the shared fixture. NOW is
 * Thursday 2026-10-29 in Johannesburg, week 2026-W44 (Monday 2026-10-26).
 *
 * - Emma: allergic to milk, a free-text kiwi allergy, does not like tomatoes;
 * - Mia: no allergy, but her school is nut-free;
 * - Leo: allergic to peanuts, so tree nuts are out too;
 * - Zoe: a nutFree diet and nothing else;
 * - Ben: no food rules at all;
 * - Odd: a child whose allergies were stored as a list, which nothing can read.
 *
 * Emma's W44 plan was filled before her milk allergy was known: Monday holds
 * a cheese sandwich, Thursday a wrap, an apple and carrots, and Monday's box
 * came home uneaten.
 */

export const LEO = 'm-leo';
export const ZOE = 'm-zoe';
export const BEN = 'm-ben';
export const ODD = 'm-odd';
export const WEEK = '2026-W44';
export const MONDAY = '2026-10-26';
export const NEXT_WEEK = '2026-W45';
export const NUT_FREE_SCHOOL = 'oakwood';

export const household = (): DocumentReference => adminDb().collection('households').doc(HOUSEHOLD);
export const lunch = (name: string): CollectionReference => household().collection(name);

interface Item {
  readonly name: string;
  readonly slot: string;
  readonly allergens?: string[];
  readonly archived?: boolean;
  readonly recipeId?: string;
}

export const ITEMS: Readonly<Record<string, Item>> = {
  cheese: { name: 'Cheese sandwich', slot: 'main', allergens: ['milk', 'wheat'] },
  wrap: { name: 'Chicken wrap', slot: 'main', allergens: ['wheat'] },
  'recipe-r1': { name: 'Rice salad', slot: 'main', allergens: [], recipeId: 'r1' },
  apple: { name: 'Apple', slot: 'fruit', allergens: [] },
  banana: { name: 'Banana', slot: 'fruit', allergens: [] },
  kiwi: { name: 'Kiwi slices', slot: 'fruit', allergens: [] },
  carrots: { name: 'Carrot sticks', slot: 'veg', allergens: [] },
  tomatoes: { name: 'Cherry tomatoes', slot: 'veg', allergens: [] },
  trail: { name: 'Trail mix', slot: 'snack', allergens: ['treeNut'] },
  crackers: { name: 'Peanut crackers', slot: 'snack', allergens: ['peanut', 'wheat'] },
  popcorn: { name: 'Popcorn', slot: 'snack', allergens: [] },
  mystery: { name: 'Mystery treat', slot: 'treat' },
  jelly: { name: 'Jelly cup', slot: 'treat', allergens: [] },
  old: { name: 'Old lolly', slot: 'treat', allergens: [], archived: true },
};

export const pickOf = (id: string): { itemId: string; name: string; allergens: string[] } => ({
  itemId: id,
  name: ITEMS[id]?.name ?? '',
  allergens: ITEMS[id]?.allergens ?? [],
});

export async function givenTheLunchBoxes(): Promise<void> {
  await givenTheOakStreetNest();
  const store = adminDb();
  const profiles = household().collection('familyProfiles');
  await profiles.doc(EMMA).set({
    isChild: true,
    allergies: { milk: { severity: 'mild' } },
    otherAllergies: { o1: { name: 'kiwi' } },
    dislikes: ['tomatoes'],
  });
  await profiles.doc(MIA).set({ isChild: true, schoolId: NUT_FREE_SCHOOL });
  await profiles.doc(LEO).set({ isChild: true, allergies: { peanut: { severity: 'severe' } } });
  await profiles.doc(ZOE).set({ isChild: true, diet: ['nutFree'] });
  await profiles.doc(BEN).set({ isChild: true });
  await profiles.doc(ODD).set({ isChild: true, allergies: ['nuts'] });
  await profiles.doc(SAM.member).set({ isChild: false });
  for (const [id, name] of [
    [LEO, 'Leo Parker'],
    [ZOE, 'Zoe Parker'],
    [BEN, 'Ben Parker'],
    [ODD, 'Odd Parker'],
  ] as const) {
    await household().collection('members').doc(id).set({ displayName: name, role: 'kid' });
  }
  await household()
    .collection('schools')
    .doc(NUT_FREE_SCHOOL)
    .set({ name: 'Oakwood', nutFree: true });

  for (const [id, item] of Object.entries(ITEMS)) {
    await lunch('lunchItems')
      .doc(id)
      .set({
        name: item.name,
        nameKey: item.name.toLowerCase(),
        slot: item.slot,
        ...(item.allergens === undefined ? {} : { allergens: item.allergens }),
        prepAhead: false,
        prepNote: null,
        archived: item.archived ?? false,
        seedKey: null,
        ...(item.recipeId === undefined ? {} : { recipeId: item.recipeId }),
        addedBy: SAM.member,
        createdAt: Timestamp.now(),
      });
  }
  for (const [id, portions] of [
    ['apple', 3],
    ['carrots', 1],
    ['cheese', 0],
    ['popcorn', 2],
  ] as const) {
    await lunch('lunchPantry')
      .doc(id)
      .set({ portions, updatedBy: SAM.member, updatedAt: Timestamp.now() });
  }

  await lunch('lunchFavourites')
    .doc('fav-emma')
    .set({
      childId: EMMA,
      name: 'The usual',
      picks: { main: pickOf('wrap'), fruit: pickOf('apple') },
      createdBy: SAM.member,
      createdAt: Timestamp.now(),
    });
  await lunch('lunchFavourites')
    .doc('fav-mia')
    .set({
      childId: MIA,
      name: 'Trail day',
      picks: { main: pickOf('wrap'), snack: pickOf('trail') },
      createdBy: SAM.member,
      createdAt: Timestamp.now(),
    });

  await lunch('lunchPlans')
    .doc(`${EMMA}_${WEEK}`)
    .set({
      childId: EMMA,
      week: WEEK,
      weekStart: MONDAY,
      slots: {
        '1_main': pickOf('cheese'),
        '2_snack': pickOf('popcorn'),
        '4_main': pickOf('wrap'),
        '4_fruit': pickOf('apple'),
        '4_veg': pickOf('carrots'),
      },
      feedback: {
        '1': { verdict: 'left', items: { main: 'left' }, by: SAM.member, at: Timestamp.now() },
      },
    });

  await store
    .collection('households')
    .doc(OTHER_HOUSEHOLD)
    .collection('lunchItems')
    .doc('foreign')
    .set({ name: 'Their apple', nameKey: 'their apple', slot: 'fruit', allergens: [] });
}
