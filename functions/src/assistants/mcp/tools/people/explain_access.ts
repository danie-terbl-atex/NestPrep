import { z } from 'zod';

import {
  AREAS,
  LEVELS,
  ROLE_DEFAULTS,
  isRestrictedRole,
  memberLevelIn,
  readGrant,
  uniformGrant,
  type Area,
  type Level,
} from '../../../../household/access';
import {
  ROLES,
  type AssignableRole,
  type HouseholdDocument,
} from '../../../../household/documents';
import { requireAccess } from '../../../assistant_access';
import { AssistantRefusal } from '../../../principal';
import type { AssistantTool } from '../../tool';
import { documentId } from '../../validators';
import { readMembers, roleOf, type HouseholdMember } from './member_documents';

/** The app's `AccessCopy.areaName` and `areaBlurb`, so the assistant says what the app says. */
export const AREA_WORDS: Record<Area, { name: string; about: string }> = {
  calendar: { name: 'Calendar', about: 'The family week: events and appointments.' },
  groceries: { name: 'Groceries', about: 'The shopping list.' },
  todos: { name: 'To-dos and chores', about: 'Tasks, routines and chores.' },
  meals: { name: 'Meal plan', about: 'What everybody is eating this week.' },
  documents: { name: 'Documents', about: 'Passports, school letters, the lease.' },
  lunch: { name: 'Lunch boxes', about: "The children's school lunches." },
  familyProfiles: { name: 'Family profiles', about: 'Allergies, likes, dislikes, school, sizes.' },
  medical: { name: 'Medication', about: 'Medicines, doses and medical notes.' },
  homeCare: { name: 'Home care', about: 'Cleaning jobs, with photos and steps.' },
  nannyHub: { name: 'Nanny hub', about: 'Child cards, emergency sheet, house rules, handover.' },
  location: {
    name: 'Where we are',
    about: 'The family map, where everybody has been, and arrival alerts.',
  },
};

/** The app's `AccessCopy.levelName` and `roleName`. */
export const LEVEL_WORDS: Record<Level, string> = {
  none: 'Hidden',
  own: 'Only theirs',
  view: 'Can see',
  edit: 'Can change',
};

export const ROLE_WORDS: Record<AssignableRole, string> = {
  admin: 'Admin',
  parent: 'Parent',
  kid: 'Child',
  helper: 'Helper',
  carer: 'Nanny or carer',
};

const input = z.strictObject({
  member_id: documentId
    .optional()
    .describe(
      'Only this member (an id from get_household or list_people). Leave out for everybody.',
    ),
});

const area = z.object({
  area: z.enum(AREAS),
  name: z.string(),
  about: z.string(),
  level: z.enum(LEVELS),
  level_name: z.string(),
});

const memberAccess = z.object({
  member_id: z.string(),
  first_name: z.string(),
  role: z.enum(ROLES),
  role_name: z.string(),
  claimed: z.boolean(),
  family: z.boolean().describe('Admins and parents see and change everything.'),
  shift_only: z
    .boolean()
    .describe(
      'Holds this access only during a booked shift, 15 minutes either side; nothing otherwise.',
    ),
  access_chosen: z
    .boolean()
    .describe(
      'False for a helper who joined before access was chosen per area: they see everything.',
    ),
  summary: z.string(),
  areas: z.array(area),
});

const output = z.object({ members: z.array(memberAccess) });

type MemberAccess = z.infer<typeof memberAccess>;

interface Levels {
  readonly levels: Record<Area, Level>;
  readonly chosen: boolean;
}

/**
 * What a member holds, area by area, the way the app's `HouseholdPermissions`
 * works it out (household ADR-0003): a claimed member from the household
 * document the rules read — family `edit`, a restricted role its recorded
 * grant, a helper from before ADR-0003 `edit` — and a profile nobody has
 * claimed what it will hold when somebody does: its own stored choice or its
 * role's defaults.
 */
export function levelsOf(member: HouseholdMember, household: HouseholdDocument): Levels {
  const claimedRole = claimedRoleOf(member, household);
  if (member.claimedBy !== null && claimedRole !== undefined) {
    const stored = household.access?.[member.claimedBy];
    return {
      levels: gradeEvery((key) => memberLevelIn(claimedRole, stored, key)),
      chosen: claimedRole !== 'helper' || readGrant(stored) !== null,
    };
  }
  if (!isRestrictedRole(member.role)) return { levels: gradeEvery(() => 'edit'), chosen: true };
  return { levels: readGrant(member.access) ?? { ...ROLE_DEFAULTS[member.role] }, chosen: true };
}

function gradeEvery(levelIn: (area: Area) => Level): Record<Area, Level> {
  const levels = uniformGrant('none');
  for (const key of AREAS) levels[key] = levelIn(key);
  return levels;
}

const shiftOnlyShape = z.object({
  shiftOnly: z.record(z.string(), z.unknown()).catch({}).default({}),
});

function shiftOnlyOf(household: HouseholdDocument): Record<string, unknown> {
  return shiftOnlyShape.parse(household).shiftOnly;
}

/** The role a claimed member holds in the household's uid→role map, the one the rules read. */
function claimedRoleOf(member: HouseholdMember, household: HouseholdDocument): string | undefined {
  if (member.claimedBy === null) return undefined;
  return Object.entries(household.members).find(([uid]) => uid === member.claimedBy)?.[1];
}

function summaryOf(
  entry: Omit<MemberAccess, 'summary' | 'areas'>,
  levels: Record<Area, Level>,
): string {
  const name = entry.first_name || 'This member';
  if (entry.family) return `${name} is family (${entry.role_name}): sees and changes everything.`;
  if (!entry.access_chosen) {
    return `${name} joined as a helper before access was chosen per area, so sees and changes everything until a parent chooses.`;
  }
  const open = AREAS.filter((key) => levels[key] !== 'none').map(
    (key) => `${AREA_WORDS[key].name} (${LEVEL_WORDS[levels[key]].toLowerCase()})`,
  );
  const sees = open.length === 0 ? `${name} sees nothing yet.` : `${name} sees ${open.join(', ')}.`;
  const shift = entry.shift_only
    ? ' Only during a booked shift, from 15 minutes before to 15 minutes after.'
    : '';
  const pending = entry.claimed
    ? ''
    : ' Nobody signs in as them yet; this is what they will get when they join.';
  return `${sees}${shift}${pending}`;
}

/**
 * `explain_access` (assistants ADR-0007; household ADR-0003; nanny-hub
 * ADR-0006): who can see and do what, per member and area, in the app's own
 * words. Read only — roles and grants change in the app, never here.
 */
export const explainAccess: AssistantTool<typeof input, typeof output> = {
  name: 'explain_access',
  title: 'Explain who can see what',
  description:
    'Explains who can see and do what in the NestPrep household, per member and per area (calendar, groceries, to-dos and chores, meal plan, documents, lunch boxes, family profiles, medication, home care, nanny hub, where we are), in the words the app uses: Hidden, Only theirs, Can see, Can change. Admins and parents see everything; children, helpers and carers have what a parent chose, and a shift-only carer has it only during a booked shift. Use it for "can the nanny see the calendar?" or "what can Emma see?". It changes nothing: roles and access are changed by an admin in the app (People, then the person, then What they can see); call get_help for the steps.',
  scope: 'people:read',
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  input,
  output,
  run: async (store, principal, { member_id }, now) => {
    const access = await requireAccess(store, principal, 'people:read', now);
    const members = (await readMembers(store, principal.householdId)).filter(
      (member) => member_id === undefined || member.id === member_id,
    );
    if (member_id !== undefined && members.length === 0) {
      throw new AssistantRefusal(
        'notFound',
        'memberNotFound',
        'No member with that id is in this household.',
      );
    }
    const shiftOnly = shiftOnlyOf(access.household);
    return {
      members: members.map((member) => {
        const claimedRole = claimedRoleOf(member, access.household);
        const role = claimedRole === undefined ? member.role : roleOf(claimedRole);
        const { levels, chosen } = levelsOf(member, access.household);
        const family = role === 'admin' || role === 'parent';
        const entry = {
          member_id: member.id,
          first_name: member.firstName,
          role,
          role_name: ROLE_WORDS[role],
          claimed: claimedRole !== undefined,
          family,
          shift_only: !family && shiftOnly[member.id] === true,
          access_chosen: chosen,
        };
        return {
          ...entry,
          summary: summaryOf(entry, levels),
          areas: AREAS.map((key) => ({
            area: key,
            name: AREA_WORDS[key].name,
            about: AREA_WORDS[key].about,
            level: levels[key],
            level_name: LEVEL_WORDS[levels[key]],
          })),
        };
      }),
    };
  },
};
