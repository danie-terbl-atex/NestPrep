import { Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';

import { wallClockOf, knownZoneOr } from '../../../../calendar_sync/zoned_time';
import { CHORE_POINT_REFUSALS } from '../../../../chore_points/errors';
import { householdRef, memberRef, MEMBERS } from '../../../../household/documents';
import type { HouseholdDocument } from '../../../../household/documents';
import { AssistantRefusal } from '../../../principal';

/**
 * What the stars tools share (assistants ADR-0007, todos ADR-0003,
 * kid-routines ADR-0001): the children of a household, its clock, and the
 * keys each document the tools write may carry — the Dart `toJson` keys and
 * the rules' lists, which `stars_contract.test.ts` holds them to.
 */

/** `rewards/{id}` as `Reward.toJson` writes it and the rules' create list allows. */
export const REWARD_KEYS = ['title', 'cost', 'icon', 'createdBy', 'createdAt'] as const;
/** The keys a reward edit may move: the rules' `onlyChanged`. */
export const REWARD_EDITABLE_KEYS = ['title', 'cost', 'icon'] as const;
/** `rewardRequests/{id}`: the four keys a client writes; the trigger adds the rest. */
export const REWARD_REQUEST_KEYS = ['rewardId', 'memberId', 'requestedBy', 'requestedAt'] as const;
/** `kidRoutines/{id}` as `KidRoutine.toJson` writes it. */
export const KID_ROUTINE_KEYS = [
  'name',
  'slot',
  'kidIds',
  'firstDate',
  'recurrence',
  'finishBy',
  'points',
  'steps',
  'createdBy',
  'createdAt',
] as const;
/** The keys a routine edit may move: the rules' `onlyChanged`. */
export const KID_ROUTINE_EDITABLE_KEYS = [
  'name',
  'slot',
  'kidIds',
  'firstDate',
  'recurrence',
  'finishBy',
  'points',
  'steps',
] as const;
/** `kidRoutineTicks/{routineId}_{kidId}_{date}` as `KidRoutineTick.toJson` writes it. */
export const KID_ROUTINE_TICK_KEYS = [
  'routineId',
  'kidId',
  'occurrenceDate',
  'doneStepIds',
  'updatedBy',
  'updatedAt',
] as const;

/** Children one household is read for: more than any family has. */
export const KID_READ_LIMIT = 30;

/** The app's reward shelf and kid routine list both read at most 100. */
export const SHELF_LIMIT = 100;
export const KID_ROUTINE_LIMIT = 100;

/** Today in the household's zone, `YYYY-MM-DD`. */
export function householdToday(household: HouseholdDocument, now: Date): string {
  return wallClockOf(now, knownZoneOr(household.timeZone)).date;
}

/** The day [at] fell on in the household's zone, or null when it is not yet stamped. */
export function dayOf(at: unknown, household: HouseholdDocument): string | null {
  if (!(at instanceof Timestamp)) return null;
  return wallClockOf(at.toDate(), knownZoneOr(household.timeZone)).date;
}

/** The first word of a display name: what a family calls each other. */
export function firstNameOf(displayName: string): string {
  return displayName.trim().split(/\s+/)[0] ?? '';
}

const storedMember = z.object({
  displayName: z.string().catch(''),
  role: z.string().catch(''),
});

/** Every `kid` profile of the household: id → first name, in name order. */
export async function readKids(
  store: Firestore,
  householdId: string,
): Promise<Map<string, string>> {
  const kids = await householdRef(store, householdId)
    .collection(MEMBERS)
    .where('role', '==', 'kid')
    .limit(KID_READ_LIMIT)
    .get();
  return new Map(
    kids.docs
      .map((doc) => [doc.id, firstNameOf(storedMember.parse(doc.data()).displayName)] as const)
      .sort(([a, an], [b, bn]) => an.localeCompare(bn) || a.localeCompare(b)),
  );
}

function refuseNotAChild(): never {
  throw new AssistantRefusal(
    'badRequest',
    'notAChild',
    'That member id is not a child in this household. Use a child id from get_household.',
  );
}

/** The first name of [memberId], read on [transaction], when it is a `kid` profile of this household. */
export async function requireKid(
  transaction: Transaction,
  store: Firestore,
  householdId: string,
  memberId: string,
): Promise<string> {
  const member = await transaction.get(memberRef(store, householdId, memberId));
  const parsed = storedMember.safeParse(member.data());
  if (!member.exists || !parsed.success || parsed.data.role !== 'kid') refuseNotAChild();
  return firstNameOf(parsed.data.displayName);
}

/** Every one of [memberIds] is a `kid` profile of this household. */
export async function requireKids(
  transaction: Transaction,
  store: Firestore,
  householdId: string,
  memberIds: readonly string[],
): Promise<void> {
  const members = await transaction.getAll(
    ...memberIds.map((id) => memberRef(store, householdId, id)),
  );
  for (const member of members) {
    const parsed = storedMember.safeParse(member.data());
    if (!member.exists || !parsed.success || parsed.data.role !== 'kid') refuseNotAChild();
  }
}

const pointsReason = z.object({
  reason: z.enum(Object.keys(CHORE_POINT_REFUSALS) as [keyof typeof CHORE_POINT_REFUSALS]),
});

/**
 * A chore-points refusal from a shared transaction body, said as the tool
 * says it; anything else is passed on untouched.
 */
export function asAssistantRefusal(error: unknown): unknown {
  if (!(error instanceof HttpsError)) return error;
  const parsed = pointsReason.safeParse(error.details);
  if (!parsed.success) return error;
  switch (parsed.data.reason) {
    case 'claimNotFound':
      return new AssistantRefusal(
        'notFound',
        'claimNotFound',
        'That chore is not waiting for anybody. get_stars lists the ones waiting for approval.',
      );
    case 'requestNotFound':
      return new AssistantRefusal(
        'notFound',
        'requestNotFound',
        'That reward request does not exist. get_stars lists each child’s requests.',
      );
    case 'alreadySettled':
      return new AssistantRefusal(
        'conflict',
        'alreadySettled',
        'That has already been dealt with, in the app or by somebody else.',
      );
    case 'notAMember':
    case 'notFamily':
      return new AssistantRefusal('forbidden', parsed.data.reason, 'Only a parent can do that.');
  }
}
