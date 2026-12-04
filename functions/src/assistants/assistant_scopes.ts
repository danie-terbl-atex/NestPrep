import type { Area } from '../household/access';

/**
 * What a member lets an assistant do, chosen on the consent page (assistants
 * ADR-0003). Each scope maps to one household area and the level the member
 * must still hold there when the call is made, so a connection never does more
 * than its member could in the app. Medical, documents, location and
 * Google or Outlook events have no scope on purpose. New scopes are only ever
 * appended: a grant stores them, and older apps drop the ones they do not know.
 */
export const ASSISTANT_SCOPES = [
  'household:read',
  'calendar:read',
  'calendar:write',
  'lists:read',
  'lists:write',
  'people:read',
  'people:write',
  'allergies:read',
  'todos:read',
  'todos:write',
  'meals:read',
  'meals:write',
  'lunch:read',
  'lunch:write',
  'homecare:read',
  'homecare:write',
  'nanny:read',
  'nanny:write',
] as const;
export type AssistantScope = (typeof ASSISTANT_SCOPES)[number];

/**
 * The scopes of the first release, the only values `get_household` may name:
 * a host keeps the output schema it was first given, and refuses an answer
 * carrying a value that schema never listed.
 */
export const V1_SCOPES = [
  'household:read',
  'calendar:read',
  'calendar:write',
  'lists:read',
  'lists:write',
] as const satisfies readonly AssistantScope[];

export interface ScopeNeed {
  readonly area: Area | null;
  readonly level: 'view' | 'edit';
}

export const SCOPE_NEEDS: Record<AssistantScope, ScopeNeed> = {
  'household:read': { area: null, level: 'view' },
  'calendar:read': { area: 'calendar', level: 'view' },
  'calendar:write': { area: 'calendar', level: 'edit' },
  'lists:read': { area: 'groceries', level: 'view' },
  'lists:write': { area: 'groceries', level: 'edit' },
  'people:read': { area: 'familyProfiles', level: 'view' },
  'people:write': { area: 'familyProfiles', level: 'edit' },
  'allergies:read': { area: 'familyProfiles', level: 'view' },
  'todos:read': { area: 'todos', level: 'view' },
  'todos:write': { area: 'todos', level: 'edit' },
  'meals:read': { area: 'meals', level: 'view' },
  'meals:write': { area: 'meals', level: 'edit' },
  'lunch:read': { area: 'lunch', level: 'view' },
  'lunch:write': { area: 'lunch', level: 'edit' },
  'homecare:read': { area: 'homeCare', level: 'view' },
  'homecare:write': { area: 'homeCare', level: 'edit' },
  'nanny:read': { area: 'nannyHub', level: 'view' },
  'nanny:write': { area: 'nannyHub', level: 'edit' },
};

export function isAssistantScope(value: string): value is AssistantScope {
  return (ASSISTANT_SCOPES as readonly string[]).includes(value);
}

/** The scopes in a space-separated OAuth `scope` string, unknown ones dropped. */
export function parseScopes(scope: string | undefined): AssistantScope[] {
  if (scope === undefined) return [];
  const wanted = new Set(scope.split(' ').filter(isAssistantScope));
  return ASSISTANT_SCOPES.filter((known) => wanted.has(known));
}
