import { FieldValue, Timestamp } from 'firebase-admin/firestore';

import { HOUSEHOLD, OTHER_HOUSEHOLD, EMMA, MIA, PAT, SAM } from './assistants_mcp_fixture';
import { adminDb } from './emulator_harness';

/**
 * The Oak Street household's people as the people tools meet them
 * (assistants ADR-0007), on top of `givenTheOakStreetNest`: Emma's full
 * family profile (allergies with severity and a note, an other allergy, diet,
 * school, sizes), medication and a guardian's consent that must never leak,
 * two schools, birthdays with and without a year (29 February among them),
 * a grandparent stored with ADR-0001's `member` role, a helper who joined
 * before access was chosen, an unclaimed helper, and a school in the other
 * household.
 */

export const OAK_PRIMARY = 'school-oak';
export const ELM_HIGH = 'school-elm';
export const ELSEWHERE_SCHOOL = 'school-elsewhere';
export const GRAN = 'm-gran';
export const OLD_HELPER = { uid: 'uid-joy', member: 'm-joy' };
export const NEW_HELPER = 'm-bongi';

/** Words that must never reach an assistant: severity, notes, other allergies, medicine, consent. */
export const NEVER_SHOWN = ['severe', 'EpiPen', 'kiwi', 'Ritalin', 'byMemberId', 'guardianConsent'];

export async function givenThePeople(): Promise<void> {
  const store = adminDb();
  const household = store.collection('households').doc(HOUSEHOLD);
  await household.update({
    [`members.${OLD_HELPER.uid}`]: 'helper',
    [`profiles.${OLD_HELPER.uid}`]: OLD_HELPER.member,
  });
  await household
    .collection('members')
    .doc(EMMA)
    .update({
      birthday: '2019-11-02',
      guardianConsent: { byMemberId: SAM.member, version: 1, at: Timestamp.now() },
    });
  await household.collection('members').doc(PAT.member).update({ birthday: '--02-29' });
  await household.collection('members').doc(MIA).update({ birthday: FieldValue.delete() });
  await household.collection('members').doc(GRAN).set({
    displayName: 'Gogo Ndlovu',
    color: 'plum',
    role: 'member',
    claimedBy: null,
    birthday: 'not a birthday',
  });
  await household.collection('members').doc(OLD_HELPER.member).set({
    displayName: 'Joy',
    color: 'mint',
    role: 'helper',
    claimedBy: OLD_HELPER.uid,
  });
  await household
    .collection('members')
    .doc(NEW_HELPER)
    .set({ displayName: 'Bongi', color: 'teal', role: 'helper', claimedBy: null });

  await household.collection('schools').doc(OAK_PRIMARY).set({
    name: 'Oak Primary',
    nutFree: true,
    createdAt: Timestamp.now(),
  });
  await household
    .collection('schools')
    .doc(ELM_HIGH)
    .set({ name: 'Elm High', nutFree: false, createdAt: Timestamp.now() });
  await store
    .collection('households')
    .doc(OTHER_HOUSEHOLD)
    .collection('schools')
    .doc(ELSEWHERE_SCHOOL)
    .set({ name: 'Elsewhere', nutFree: false, createdAt: Timestamp.now() });

  await household
    .collection('familyProfiles')
    .doc(EMMA)
    .set({
      isChild: true,
      likes: ['Pasta', 'Lego'],
      dislikes: ['Mushrooms'],
      diet: ['nutFree', 'vegetarian'],
      allergies: { peanut: { severity: 'severe', note: 'EpiPen in her bag' } },
      otherAllergies: { o1: { name: 'kiwi', severity: 'mild', note: null } },
      schoolId: OAK_PRIMARY,
      grade: 'Grade 2',
      clothingSize: '7-8',
      shoeSize: '12',
    });
  await household
    .collection('memberHealth')
    .doc(EMMA)
    .set({ medications: { med1: { name: 'Ritalin', dose: '10 mg' } } });
}
