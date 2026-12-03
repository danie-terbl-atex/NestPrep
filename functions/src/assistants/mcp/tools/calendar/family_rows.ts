import type { Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';

import { COPARENT_LINKS } from '../../../../coparent/coparent_refs';
import { MAX_CYCLE_WEEKS, side, type Side } from '../../../../coparent/schedule_schema';
import { HOUSEHOLDS } from '../../../../household/documents';
import { requireAccess } from '../../../assistant_access';
import { AssistantRefusal, type AssistantPrincipal } from '../../../principal';
import { occurrencesBetween } from '../people/birthday';
import { readMembers, type HouseholdMember } from '../people/member_documents';
import { custodyDaysBetween } from './custody_days';

/**
 * Birthdays and the two-homes schedule as calendar rows (birthdays ADR-0001,
 * household ADR-0004, assistants ADR-0007): derived every time from the
 * members and each active link, never stored, exactly as the week view
 * derives them. Shared by `list_events`, `get_custody` and the integrator's
 * `get_day`.
 *
 * Connections made before v2 consented to wording that promised no birthdays
 * and no co-parenting, and they hold `calendar:read`. So both need
 * `people:read` as well: `requireFamilyDetails` refuses without it, and
 * `mayReadFamilyDetails` says whether to leave them out.
 */

/** Links one household can hold; far more than any family has children. */
const LINK_READ_LIMIT = 50;

export async function requireFamilyDetails(
  store: Firestore,
  principal: AssistantPrincipal,
  now: Date,
): Promise<void> {
  if (!principal.scopes.includes('people:read')) {
    throw new AssistantRefusal(
      'badRequest',
      'familyDetailsNotGranted',
      'Birthdays and the two-homes schedule need this connection to be allowed family details (people:read). Ask the member to reconnect NestPrep and allow family details.',
    );
  }
  await requireAccess(store, principal, 'people:read', now);
}

/** Whether birthday and custody rows may be shown to this connection at all. */
export async function mayReadFamilyDetails(
  store: Firestore,
  principal: AssistantPrincipal,
  now: Date,
): Promise<boolean> {
  if (!principal.scopes.includes('people:read')) return false;
  await requireAccess(store, principal, 'people:read', now);
  return true;
}

export interface BirthdayRow {
  readonly memberId: string;
  readonly firstName: string;
  readonly date: string;
  readonly turning: number | null;
}

/** Every birthday from [from] to [to], by day, then name, then id — the app's agenda order. */
export function birthdayRowsOf(
  members: readonly HouseholdMember[],
  from: string,
  to: string,
): BirthdayRow[] {
  return members
    .flatMap((member) =>
      member.birthday === null
        ? []
        : occurrencesBetween(member.birthday, from, to).map(({ date, turning }) => ({
            memberId: member.id,
            firstName: member.firstName,
            displayName: member.displayName,
            date,
            turning,
          })),
    )
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.displayName.toLowerCase().localeCompare(b.displayName.toLowerCase()) ||
        a.memberId.localeCompare(b.memberId),
    )
    .map(({ memberId, firstName, date, turning }) => ({ memberId, firstName, date, turning }));
}

export async function readBirthdayRows(
  store: Firestore,
  householdId: string,
  from: string,
  to: string,
): Promise<BirthdayRow[]> {
  return birthdayRowsOf(await readMembers(store, householdId), from, to);
}

/** A birthday's title, in the app's words: "Emma turns 7", or "Emma's birthday". */
export function birthdayTitle(row: BirthdayRow): string {
  return row.turning === null
    ? `${row.firstName}’s birthday`
    : `${row.firstName} turns ${String(row.turning)}`;
}

const home = z.object({ name: z.string(), color: z.string() });

const storedLink = z.object({
  status: z.literal('active'),
  ownSide: side,
  childMemberId: z.string(),
  childName: z.string(),
  homes: z.object({ a: home, b: home }),
  schedule: z.object({
    startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    cycleWeeks: z.number().int().min(1).max(MAX_CYCLE_WEEKS),
    blocks: z.array(
      z.object({
        side,
        weekOffset: z.number().int().min(0),
        weekdays: z.array(z.number().int()),
      }),
    ),
    handoverMinute: z
      .number()
      .int()
      .min(0)
      .max(24 * 60 - 1)
      .nullable()
      .optional()
      .catch(null),
  }),
  overrides: z.record(z.string(), z.unknown()).catch({}).default({}),
});

/** This household's copy of one active two-homes link, read without its handovers or requests. */
export interface ActiveLink extends z.infer<typeof storedLink> {
  readonly id: string;
}

/**
 * The household's active links, in the order they were made. Only the link
 * documents are read: `handovers/*` carries medicine and `requests/*` the
 * adults' negotiation, and neither is ever opened here.
 */
export async function readActiveLinks(
  store: Firestore,
  householdId: string,
): Promise<ActiveLink[]> {
  const snapshot = await store
    .collection(HOUSEHOLDS)
    .doc(householdId)
    .collection(COPARENT_LINKS)
    .where('status', '==', 'active')
    .limit(LINK_READ_LIMIT)
    .get();
  return snapshot.docs
    .map((doc) => ({
      id: doc.id,
      created: doc.createTime.toMillis(),
      parsed: storedLink.safeParse(doc.data()),
    }))
    .sort((a, b) => a.created - b.created)
    .flatMap(({ id, parsed }) => (parsed.success ? [{ id, ...parsed.data }] : []));
}

export interface CustodyRow {
  readonly linkId: string;
  readonly childMemberId: string;
  readonly childName: string;
  readonly date: string;
  readonly side: Side;
  readonly homeName: string;
  readonly homeColor: string;
  readonly withThisHousehold: boolean;
  readonly isHandover: boolean;
  readonly handoverMinute: number | null;
}

/** One row per child per day they have a home, links in the order they were made. */
export function custodyRowsOf(
  links: readonly ActiveLink[],
  from: string,
  to: string,
): CustodyRow[] {
  return links.flatMap((link) =>
    custodyDaysBetween(link.schedule, link.overrides, from, to).map((day) => ({
      linkId: link.id,
      childMemberId: link.childMemberId,
      childName: link.childName,
      date: day.date,
      side: day.side,
      homeName: link.homes[day.side].name,
      homeColor: link.homes[day.side].color,
      withThisHousehold: day.side === link.ownSide,
      isHandover: day.isHandover,
      handoverMinute: link.schedule.handoverMinute ?? null,
    })),
  );
}

/** The app's band words: "Emma · with Mum's home", and "Emma goes to Mum's home" on a change day. */
export function custodyTitle(row: CustodyRow): string {
  return `${row.childName} · with ${row.homeName}`;
}

export function handoverTitle(row: CustodyRow): string {
  return `${row.childName} goes to ${row.homeName}`;
}
