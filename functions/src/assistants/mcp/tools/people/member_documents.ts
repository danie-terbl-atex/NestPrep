import type { Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';

import { FAMILY_PROFILES } from '../../../../family_profiles/member_details';
import { HOUSEHOLDS, MEMBERS, ROLES, type AssignableRole } from '../../../../household/documents';
import { parseBirthday, type Birthday } from './birthday';

/**
 * The people of a household as the assistant tools read them (household
 * ADR-0001, ADR-0003; family-profiles ADR-0001; assistants ADR-0007): each
 * member document read defensively, the way the Dart `Member` reads one, and
 * the family profile beside it.
 */
export const SCHOOLS = 'schools';

/** More schools than any household keeps; the app's own `schoolLimit` reads as many. */
const SCHOOL_READ_LIMIT = 100;

/** The allergen codes the rules accept (`isAllergyMap`); the app's `Allergen`. */
export const ALLERGENS = [
  'peanut',
  'treeNut',
  'milk',
  'egg',
  'wheat',
  'soy',
  'fish',
  'shellfish',
  'sesame',
] as const;

/** The diet tags the rules accept (`isFamilyProfile`); the app's `DietaryFlag`. */
export const DIET_FLAGS = [
  'nutFree',
  'vegetarian',
  'vegan',
  'halal',
  'kosher',
  'noPork',
  'glutenFree',
  'dairyFree',
] as const;

const storedMember = z.object({
  displayName: z.string().catch(''),
  color: z.string().catch(''),
  role: z.string().catch('carer'),
  birthday: z.unknown().optional(),
  claimedBy: z.string().nullable().catch(null).default(null),
  access: z.unknown().optional(),
});

const text = z.string().nullable().catch(null).default(null);

const storedProfile = z.object({
  isChild: z.boolean().catch(false).default(false),
  likes: z.array(z.string()).catch([]).default([]),
  dislikes: z.array(z.string()).catch([]).default([]),
  diet: z.array(z.string()).catch([]).default([]),
  allergies: z.record(z.string(), z.unknown()).catch({}).default({}),
  schoolId: text,
  grade: text,
  clothingSize: text,
  shoeSize: text,
});
export type StoredProfile = z.infer<typeof storedProfile>;

const storedSchool = z.object({
  name: z.string().catch(''),
  nutFree: z.boolean().catch(false).default(false),
});

export interface HouseholdMember {
  readonly id: string;
  readonly displayName: string;
  readonly firstName: string;
  readonly color: string;
  readonly storedRole: string;
  readonly role: AssignableRole;
  readonly birthday: Birthday | null;
  readonly claimedBy: string | null;
  readonly access: unknown;
}

export interface School {
  readonly id: string;
  readonly name: string;
  readonly nutFree: boolean;
}

/** The first word of a display name: what a family calls each other. */
export function firstNameOf(displayName: string): string {
  return displayName.trim().split(/\s+/)[0] ?? '';
}

/**
 * A stored role as the app's `MemberRole.fromName` reads it: ADR-0001's
 * `member` is a parent, and a name this build does not know is a carer.
 */
export function roleOf(stored: string): AssignableRole {
  if (stored === 'member') return 'parent';
  return (ROLES as readonly string[]).includes(stored) ? (stored as AssignableRole) : 'carer';
}

export function memberOf(id: string, data: unknown): HouseholdMember {
  const member = storedMember.parse(data ?? {});
  return {
    id,
    displayName: member.displayName,
    firstName: firstNameOf(member.displayName),
    color: member.color,
    storedRole: member.role,
    role: roleOf(member.role),
    birthday: parseBirthday(member.birthday),
    claimedBy: member.claimedBy,
    access: member.access,
  };
}

/** Every member, ordered the way `get_household` lists them: first name, then id. */
export async function readMembers(
  store: Firestore,
  householdId: string,
): Promise<HouseholdMember[]> {
  const snapshot = await store.collection(HOUSEHOLDS).doc(householdId).collection(MEMBERS).get();
  return snapshot.docs
    .map((doc) => memberOf(doc.id, doc.data()))
    .sort((a, b) => a.firstName.localeCompare(b.firstName) || a.id.localeCompare(b.id));
}

export function profileOf(data: unknown): StoredProfile {
  return storedProfile.parse(data ?? {});
}

export async function readProfiles(
  store: Firestore,
  householdId: string,
): Promise<Map<string, StoredProfile>> {
  const snapshot = await store
    .collection(HOUSEHOLDS)
    .doc(householdId)
    .collection(FAMILY_PROFILES)
    .get();
  return new Map(snapshot.docs.map((doc) => [doc.id, profileOf(doc.data())]));
}

export async function readSchools(store: Firestore, householdId: string): Promise<School[]> {
  const snapshot = await store
    .collection(HOUSEHOLDS)
    .doc(householdId)
    .collection(SCHOOLS)
    .limit(SCHOOL_READ_LIMIT)
    .get();
  return snapshot.docs
    .map((doc) => ({ id: doc.id, ...storedSchool.parse(doc.data()) }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

/** The allergen codes recorded on a profile, in the vocabulary's order; never severity or notes. */
export function allergenCodesOf(profile: StoredProfile): (typeof ALLERGENS)[number][] {
  return ALLERGENS.filter((code) => code in profile.allergies);
}

export function dietOf(profile: StoredProfile): (typeof DIET_FLAGS)[number][] {
  return DIET_FLAGS.filter((flag) => profile.diet.includes(flag));
}
