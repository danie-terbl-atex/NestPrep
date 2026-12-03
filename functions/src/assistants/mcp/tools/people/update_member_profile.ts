import type { DocumentData } from 'firebase-admin/firestore';
import { z } from 'zod';

import { FAMILY_PROFILES } from '../../../../family_profiles/member_details';
import { householdRef, memberRef } from '../../../../household/documents';
import { normalisedName } from '../../../../home_care/restock_decision';
import { requireAccess } from '../../../assistant_access';
import { AssistantRefusal } from '../../../principal';
import { consumeWriteAllowance, recordActivity } from '../../activity_log';
import type { AssistantTool } from '../../tool';
import { documentId } from '../../validators';
import { birthdayText, parseBirthday } from './birthday';
import { SCHOOLS, memberOf, profileOf, readSchools } from './member_documents';
import { householdToday, person, personOf, readsAllergies } from './list_people';

/** The rules' `isShortList`, the app's `FamilyEdits.listLimit`. */
export const PROFILE_LIST_LIMIT = 30;

/** The rules' `isOptionalText(…, 40)` for grade and both sizes. */
export const PROFILE_TEXT_LIMIT = 40;

/** One like or dislike: a chip on a card. The rules bound only the count. */
export const PROFILE_ITEM_LIMIT = 80;

/** The family-profile keys this tool may move: the app's `saveSchooling`, `saveSizes` and the food sheet's lists. */
export const PROFILE_KEYS = [
  'schoolId',
  'grade',
  'clothingSize',
  'shoeSize',
  'likes',
  'dislikes',
] as const;

/** The member key this tool may move: the app's `updateMember` birthday. */
export const MEMBER_KEYS = ['birthday'] as const;

const profileText = z
  .string()
  .trim()
  .max(PROFILE_TEXT_LIMIT)
  .nullable()
  .optional()
  .describe(`Up to ${String(PROFILE_TEXT_LIMIT)} characters. null or "" clears it.`);

const chips = z.array(z.string().trim().max(PROFILE_ITEM_LIMIT)).max(PROFILE_LIST_LIMIT).optional();

const input = z.strictObject({
  member_id: documentId.describe('Whose profile (an id from list_people or get_household).'),
  birthday: z
    .string()
    .nullable()
    .optional()
    .describe('YYYY-MM-DD, or --MM-DD when the year is not known. null clears it. Admins only.'),
  school_id: documentId
    .nullable()
    .optional()
    .describe("A school id from list_people's schools. null clears it."),
  grade: profileText,
  clothing_size: profileText,
  shoe_size: profileText,
  likes: chips.describe(
    `The whole list of likes, replacing what is there (at most ${String(PROFILE_LIST_LIMIT)}). Send the current list with the change.`,
  ),
  dislikes: chips.describe(
    `The whole list of dislikes, replacing what is there (at most ${String(PROFILE_LIST_LIMIT)}). Send the current list with the change.`,
  ),
});

const output = z.object({ person });

/** Blank is absent, as the app's `FamilyEdits.tidyText` stores it. */
function tidyText(value: string | null): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

/** Trimmed, blanks dropped, each thing once however it was capitalised: `FamilyEdits.tidyList`. */
export function tidyList(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const value of values) {
    const key = normalisedName(value);
    if (value.trim() === '' || seen.has(key)) continue;
    seen.add(key);
    kept.push(value.trim());
  }
  return kept.slice(0, PROFILE_LIST_LIMIT);
}

/**
 * A birthday the app's picker could have written: a real day (29 February
 * with no year), and not after today.
 */
function birthdayFrom(value: string, today: string): string {
  const birthday = parseBirthday(value);
  if (birthday === null || (birthday.year !== null && value > today)) {
    throw new AssistantRefusal(
      'badRequest',
      'badBirthday',
      'A birthday is a real day, YYYY-MM-DD (not in the future), or --MM-DD when the year is not known.',
    );
  }
  return birthdayText(birthday);
}

/**
 * `update_member_profile` (assistants ADR-0007; birthdays ADR-0001;
 * family-profiles ADR-0001): what the rules let the same member change from
 * the app, and only that. A birthday is on the member document, which only an
 * admin updates; school, grade, sizes, likes and dislikes are on
 * `familyProfiles/{memberId}`, which an admin writes for anybody and anybody
 * else for their own claimed profile (`mayEditProfile`). A school must be one
 * of this household's. Allergies, diet, medication and `isChild` are never
 * written. Each document gets only the keys that move, merged, as the app's
 * repository writes them, with one activity line in the same transaction.
 */
export const updateMemberProfile: AssistantTool<typeof input, typeof output> = {
  name: 'update_member_profile',
  title: 'Change a family profile',
  description:
    "Changes a member's NestPrep family profile: birthday (YYYY-MM-DD, or --MM-DD when the year is unknown), school (an id from list_people's schools), grade, clothing size, shoe size, likes and dislikes. Send only what changes; likes and dislikes replace the whole list, so call list_people first and send the full new list. An admin may change anybody's profile; a parent only their own, and only an admin changes a birthday. It never changes allergies, diet, medication, a name, a role or access: those stay in the app. It overwrites what was there, so confirm with the member first. Returns the profile as list_people shows it.",
  scope: 'people:write',
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  input,
  output,
  run: async (store, principal, args, now) => {
    const access = await requireAccess(store, principal, 'people:write', now);
    const today = householdToday(access.household.timeZone, now);
    const isAdmin = access.role === 'admin';

    const memberChange: DocumentData = {};
    if (args.birthday !== undefined) {
      if (!isAdmin) {
        throw new AssistantRefusal(
          'forbidden',
          'adminOnly',
          'Only an admin can change a birthday in NestPrep.',
        );
      }
      memberChange['birthday'] = args.birthday === null ? null : birthdayFrom(args.birthday, today);
    }
    const profileChange: DocumentData = {};
    if (args.school_id !== undefined) profileChange['schoolId'] = args.school_id;
    if (args.grade !== undefined) profileChange['grade'] = tidyText(args.grade);
    if (args.clothing_size !== undefined)
      profileChange['clothingSize'] = tidyText(args.clothing_size);
    if (args.shoe_size !== undefined) profileChange['shoeSize'] = tidyText(args.shoe_size);
    if (args.likes !== undefined) profileChange['likes'] = tidyList(args.likes);
    if (args.dislikes !== undefined) profileChange['dislikes'] = tidyList(args.dislikes);

    const changesProfile = Object.keys(profileChange).length > 0;
    if (!changesProfile && Object.keys(memberChange).length === 0) {
      throw new AssistantRefusal(
        'badRequest',
        'nothingToChange',
        'Say at least one thing to change.',
      );
    }
    if (changesProfile && !isAdmin && args.member_id !== access.memberId) {
      throw new AssistantRefusal(
        'forbidden',
        'notYourProfile',
        "Only an admin can change somebody else's profile in NestPrep. A parent changes their own.",
      );
    }
    await consumeWriteAllowance(store, principal, now);

    const household = householdRef(store, principal.householdId);
    const memberDoc = memberRef(store, principal.householdId, args.member_id);
    const profileDoc = household.collection(FAMILY_PROFILES).doc(args.member_id);
    const withAllergies = await readsAllergies(store, principal, now);

    const { member, profile } = await store.runTransaction(async (transaction) => {
      const [memberSnapshot, profileSnapshot] = await Promise.all([
        transaction.get(memberDoc),
        transaction.get(profileDoc),
      ]);
      if (!memberSnapshot.exists) {
        throw new AssistantRefusal(
          'notFound',
          'memberNotFound',
          'No member with that id is in this household.',
        );
      }
      const before = profileOf(profileSnapshot.data());
      const schoolId = args.school_id;
      if (typeof schoolId === 'string' && schoolId !== before.schoolId) {
        const school = await transaction.get(household.collection(SCHOOLS).doc(schoolId));
        if (!school.exists) {
          throw new AssistantRefusal(
            'notFound',
            'schoolNotFound',
            "That school is not one of this household's. list_people lists them; an admin adds a school in the app.",
          );
        }
      }
      if (Object.keys(memberChange).length > 0) transaction.update(memberDoc, memberChange);
      if (changesProfile) transaction.set(profileDoc, profileChange, { merge: true });
      recordActivity(
        transaction,
        store,
        { principal, memberId: access.memberId },
        'update_member_profile',
        [{ kind: 'member', id: args.member_id }],
        now,
      );
      return {
        member: memberOf(memberSnapshot.id, { ...memberSnapshot.data(), ...memberChange }),
        profile: profileOf({ ...profileSnapshot.data(), ...profileChange }),
      };
    });
    const schools = await readSchools(store, principal.householdId);
    return { person: personOf(member, profile, schools, today, withAllergies) };
  },
};
