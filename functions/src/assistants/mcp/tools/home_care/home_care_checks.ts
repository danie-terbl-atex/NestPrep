import type { DocumentSnapshot, Firestore, Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';

import { parsed } from '../../../../frames/frame_documents';

import { knownZoneOr, wallClockOf } from '../../../../calendar_sync/zoned_time';
import {
  ROLE_DEFAULTS,
  isFamilyRole,
  isRestrictedRole,
  memberLevelIn,
  readGrant,
  type Level,
} from '../../../../household/access';
import { MEMBERS, householdRef, type HouseholdDocument } from '../../../../household/documents';
import { MEMBER_LIMIT } from '../../../../notifications/household_roster';
import { readFlag, type FeatureFlag } from '../../../../shared/feature_flags';
import { AssistantRefusal } from '../../../principal';
import { timeOf } from '../../validators';
import { HOME_CARE_PRODUCTS, HOME_CARE_ROOMS, homeCareOf, storedRoom } from './home_care_documents';

/**
 * What every home-care tool needs beside its own documents (assistants
 * ADR-0007; home-care ADR-0001, household ADR-0003): who in the household may
 * be given a job, the rooms and products a job may name, the household's
 * clock, and the steps a family writes with the ids the app gives them.
 */

const storedMember = z.object({
  displayName: z.string().catch(''),
  role: z.string().catch(''),
  claimedBy: z.string().nullable().catch(null).default(null),
  access: z.unknown().optional(),
});
type StoredMember = z.infer<typeof storedMember>;

export function firstNameOf(displayName: string): string {
  return displayName.trim().split(/\s+/)[0] ?? '';
}

/**
 * A member's level in `homeCare`, as the app's `HomeCareAccess.helpersIn`
 * reads it: a claimed profile by its account's role and grant on the
 * household (the rules' `levelIn`), an unclaimed one by its role and the
 * grant stored on the profile, or that role's defaults.
 */
export function homeCareLevelOf(household: HouseholdDocument, member: StoredMember): Level {
  if (member.claimedBy !== null) {
    const role = household.members[member.claimedBy];
    if (role === undefined) return 'none';
    return memberLevelIn(role, household.access?.[member.claimedBy], 'homeCare');
  }
  if (isFamilyRole(member.role)) return 'edit';
  if (!isRestrictedRole(member.role)) return 'none';
  return (readGrant(member.access) ?? ROLE_DEFAULTS[member.role]).homeCare;
}

/** Each member's first name, by member id. */
export async function firstNames(
  store: Firestore,
  householdId: string,
): Promise<Readonly<Record<string, string>>> {
  const members = await householdRef(store, householdId)
    .collection(MEMBERS)
    .limit(MEMBER_LIMIT)
    .get();
  return Object.fromEntries(
    members.docs.flatMap((doc) => {
      const member = parsed(storedMember, doc.data());
      return member === null ? [] : [[doc.id, firstNameOf(member.displayName)] as const];
    }),
  );
}

function refuseHelper(): never {
  throw new AssistantRefusal(
    'badRequest',
    'notAHelper',
    'That member cannot be given home-care work: they need access to home care in NestPrep. Use a member id from get_household who helps in the home.',
  );
}

/** Refuses unless [memberId] is a profile here that the household lets see home care. */
export async function requireHomeCareHelper(
  transaction: Transaction,
  store: Firestore,
  householdId: string,
  household: HouseholdDocument,
  memberId: string,
): Promise<void> {
  const snapshot = await transaction.get(
    householdRef(store, householdId).collection(MEMBERS).doc(memberId),
  );
  const member = parsed(storedMember, snapshot.data());
  if (member === null || homeCareLevelOf(household, member) === 'none') refuseHelper();
}

/** Refuses unless the room is one of this household's. */
export async function requireRoom(
  transaction: Transaction,
  store: Firestore,
  householdId: string,
  roomId: string,
): Promise<void> {
  const room = await transaction.get(homeCareOf(store, householdId, HOME_CARE_ROOMS).doc(roomId));
  if (parsed(storedRoom, room.data()) !== null) return;
  throw new AssistantRefusal(
    'badRequest',
    'unknownRoom',
    'There is no room with that id. Use a room id from get_home_care_day.',
  );
}

/** Refuses unless every product is in this household's library. */
export async function requireProducts(
  transaction: Transaction,
  store: Firestore,
  householdId: string,
  productIds: readonly string[],
): Promise<void> {
  if (productIds.length === 0) return;
  const products = homeCareOf(store, householdId, HOME_CARE_PRODUCTS);
  const found: DocumentSnapshot[] = await transaction.getAll(
    ...productIds.map((id) => products.doc(id)),
  );
  if (found.every((product) => product.exists)) return;
  throw new AssistantRefusal(
    'badRequest',
    'unknownProduct',
    'One of those products is not in the household library. Use product ids from list_home_products.',
  );
}

/** The household's zone and today's date in it. */
export function householdClock(
  household: HouseholdDocument,
  now: Date,
): { zone: string; today: string } {
  const zone = knownZoneOr(household.timeZone);
  return { zone, today: wallClockOf(now, zone).date };
}

/** An instant as the household's wall clock: its day and `HH:MM`. */
export function wallClock(instant: Date, zone: string): { date: string; time: string } {
  const clock = wallClockOf(instant, zone);
  return { date: clock.date, time: timeOf(clock.minute) };
}

export interface StepInput {
  readonly id?: string | undefined;
  readonly text: string;
}

export interface Step {
  readonly id: string;
  readonly text: string;
}

/**
 * The steps (or routine items) after an edit: a line naming a current id
 * keeps it, so its tick survives; a new line gets the app's next free
 * `{prefix}{n}` (`JobDetails.withStepAdded`, `RoutineDraft.withItemAdded`),
 * never a removed step's, so no tick moves onto a new line. An id that is not
 * a current one, or one named twice, is refused.
 */
export function stepsAfter(
  current: readonly Step[],
  wanted: readonly StepInput[],
  prefix: 's' | 'i',
): Step[] {
  const known = new Set(current.map((step) => step.id));
  const kept = wanted.flatMap((step) => (step.id === undefined ? [] : [step.id]));
  if (kept.some((id) => !known.has(id)) || new Set(kept).size !== kept.length) {
    throw new AssistantRefusal(
      'badRequest',
      'unknownStepId',
      'Keep a step by its current id, once each; leave the id out for a new step.',
    );
  }
  const used = new Set(known);
  const steps: Step[] = [];
  for (const step of wanted) {
    if (step.id !== undefined) {
      steps.push({ id: step.id, text: step.text });
      continue;
    }
    let next = steps.length + 1;
    while (used.has(`${prefix}${String(next)}`)) next++;
    const id = `${prefix}${String(next)}`;
    used.add(id);
    steps.push({ id, text: step.text });
  }
  return steps;
}

/** Refuses while a part of home care is switched off in the app, which then shows none of it. */
export async function requireSwitchedOnInApp(
  store: Firestore,
  flag: FeatureFlag,
  what: string,
): Promise<void> {
  if (await readFlag(store, flag)) return;
  throw new AssistantRefusal(
    'forbidden',
    'notSwitchedOn',
    `${what} is not switched on in NestPrep yet.`,
  );
}
