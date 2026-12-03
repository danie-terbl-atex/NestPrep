import { Timestamp } from 'firebase-admin/firestore';

import { EMMA, HOUSEHOLD, MIA } from './assistants_mcp_fixture';
import { adminDb } from './emulator_harness';

/**
 * Emma between two homes (household ADR-0004; assistants ADR-0007), on top
 * of `givenTheOakStreetNest`: this household's copy of an active link in the
 * shape the co-parenting Functions write it — alternating weeks from Monday
 * 28 September 2026, Mum's home (this one, side a) from Friday, changing at
 * 17:00 — with a handover note carrying medicine and a change request under
 * it that no tool may read; an ended link for Mia; a synced Google event the
 * privacy policy keeps out; and Emma's birthday inside the window.
 */

export const LINK = 'link-emma';
export const MEDICINE = 'Calpol 5 ml at 18:00';
export const REQUEST_NOTE = 'Can we swap the 6th?';
export const SYNCED_TITLE = 'Dentist from Google';

/** The Dart fixtures' schedule, as `CustodyPresets.alternatingWeeks` writes it. */
export const SCHEDULE = {
  pattern: 'alternatingWeeks',
  startsOn: '2026-09-28',
  cycleWeeks: 2,
  blocks: [
    { side: 'b', weekOffset: 0, weekdays: [1, 2, 3, 4] },
    { side: 'a', weekOffset: 0, weekdays: [5, 6, 7] },
    { side: 'a', weekOffset: 1, weekdays: [1, 2, 3, 4] },
    { side: 'b', weekOffset: 1, weekdays: [5, 6, 7] },
  ],
  handoverMinute: 17 * 60,
};

export async function givenTwoHomes(overrides: Record<string, string> = {}): Promise<void> {
  const household = adminDb().collection('households').doc(HOUSEHOLD);
  const link = household.collection('coParentLinks').doc(LINK);
  await link.set({
    status: 'active',
    ownSide: 'a',
    childMemberId: EMMA,
    childName: 'Emma',
    homes: { a: { name: "Mum's home", color: 'coral' }, b: { name: "Dad's home", color: 'sky' } },
    schedule: SCHEDULE,
    overrides,
    awaitingSide: null,
    endedBySide: null,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  });
  await link.collection('handovers').doc('2026-10-30').set({ medicine: MEDICINE });
  await link.collection('requests').doc('r1').set({ note: REQUEST_NOTE });
  await household
    .collection('coParentLinks')
    .doc('link-mia')
    .set({
      status: 'ended',
      ownSide: 'b',
      childMemberId: MIA,
      childName: 'Mia',
      homes: { a: { name: 'Gone', color: 'lime' }, b: { name: 'Here', color: 'mint' } },
      schedule: SCHEDULE,
      overrides: {},
    });
  await household.collection('syncedEvents').doc('google-1').set({
    title: SYNCED_TITLE,
    date: '2026-10-30',
    startMinute: 600,
    endMinute: 660,
    memberIds: [],
  });
  await household.collection('members').doc(EMMA).update({ birthday: '2019-11-02' });
}
