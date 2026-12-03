import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { CALENDAR_TOOLS } from '../../../src/assistants/mcp/tools/calendar';
import { HELP_TOOLS } from '../../../src/assistants/mcp/tools/help';
import { PEOPLE_TOOLS } from '../../../src/assistants/mcp/tools/people';
import { ALLERGENS, DIET_FLAGS } from '../../../src/assistants/mcp/tools/people/member_documents';
import {
  MEMBER_KEYS,
  PROFILE_KEYS,
  PROFILE_LIST_LIMIT,
  PROFILE_TEXT_LIMIT,
  tidyList,
} from '../../../src/assistants/mcp/tools/people/update_member_profile';

/**
 * What `update_member_profile` writes is read by Dart and judged by the rules
 * (assistants ADR-0005, ADR-0007), so this reads the generated Dart
 * converters and the rules partials and fails the day either disagrees with
 * the keys the tool moves: every key ⊆ the Dart `toJson` and ⊆ the rules'
 * lists, so the app can still edit what the assistant wrote.
 */

const REPO = join(__dirname, '..', '..', '..', '..');

function read(path: string): string {
  return readFileSync(join(REPO, path), 'utf8');
}

function quoted(list: string): string[] {
  return [...list.matchAll(/'([^']+)'/g)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]],
  );
}

function dartStoredKeys(path: string, type: string): string[] {
  const body = new RegExp(`_\\$${type}ToJson\\([^)]*\\)\\s*=>([\\s\\S]*?)\\n\\s*};`).exec(
    read(path),
  );
  if (body?.[1] === undefined) throw new Error(`could not find _$${type}ToJson in ${path}`);
  return [...body[1].matchAll(/'([^']+)':/g)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]],
  );
}

function rulesList(path: string, anchor: string, call: string): string[] {
  const source = read(path);
  const from = source.indexOf(anchor);
  if (from < 0) throw new Error(`no ${anchor} in ${path}`);
  const list = new RegExp(`${call}\\(\\s*\\[([^\\]]*)\\]`).exec(source.slice(from));
  if (list?.[1] === undefined) throw new Error(`no ${call} after ${anchor} in ${path}`);
  return quoted(list[1]);
}

const PROFILE_DART = 'app/lib/features/family_profiles/model/family_profile.g.dart';
const MEMBER_DART = 'app/lib/features/household/model/member.g.dart';
const PROFILE_RULES = 'rules/firestore/household/family_profiles.rules';
const HOUSEHOLD_RULES = 'rules/firestore/household/household.rules';

describe('the family profile an assistant changes is the one Dart stores and the rules accept', () => {
  it('every key it moves is a key FamilyProfile.toJson writes', () => {
    const dart = dartStoredKeys(PROFILE_DART, 'FamilyProfile');
    expect(dart).toContain('isChild');
    for (const key of PROFILE_KEYS) expect(dart).toContain(key);
  });

  it("and a key the rules' isFamilyProfile allows", () => {
    const allowed = rulesList(PROFILE_RULES, 'function isFamilyProfile', 'hasOnly');
    for (const key of PROFILE_KEYS) expect(allowed).toContain(key);
  });

  it('and never isChild, allergies, otherAllergies or diet', () => {
    for (const key of ['isChild', 'allergies', 'otherAllergies', 'diet']) {
      expect(PROFILE_KEYS as readonly string[]).not.toContain(key);
    }
  });

  it("the limits are the rules' own: 30 likes or dislikes, 40 characters of grade or size", () => {
    expect(read(PROFILE_RULES)).toMatch(
      new RegExp(`value\\.size\\(\\) <= ${String(PROFILE_LIST_LIMIT)}`),
    );
    for (const field of ['grade', 'clothingSize', 'shoeSize']) {
      expect(read(PROFILE_RULES)).toContain(
        `isOptionalText(data.get('${field}', null), ${String(PROFILE_TEXT_LIMIT)})`,
      );
    }
    expect(read('app/lib/features/family_profiles/state/family_edits.dart')).toContain(
      `listLimit = ${String(PROFILE_LIST_LIMIT)}`,
    );
  });

  it("the vocabularies the tool reads are the rules' allergen and diet lists", () => {
    expect(rulesList(PROFILE_RULES, 'function isAllergyMap', 'hasOnly')).toEqual([...ALLERGENS]);
    expect(rulesList(PROFILE_RULES, "data.get('diet', [])", 'hasOnly')).toEqual([...DIET_FLAGS]);
  });

  it('a list is tidied as FamilyEdits.tidyList tidies it', () => {
    expect(tidyList([' Pasta', 'pasta ', '', '  ', 'Lego  bricks', 'lego bricks'])).toEqual([
      'Pasta',
      'Lego  bricks',
    ]);
  });
});

describe('the member key an assistant changes is the one Dart stores and the rules let an admin change', () => {
  it('birthday is a key Member.toJson writes', () => {
    for (const key of MEMBER_KEYS) expect(dartStoredKeys(MEMBER_DART, 'Member')).toContain(key);
  });

  it("and in the members update rule's onlyChanged list, which only an admin passes", () => {
    const anchor = 'match /members/{memberId}';
    for (const key of MEMBER_KEYS)
      expect(rulesList(HOUSEHOLD_RULES, anchor, 'onlyChanged')).toContain(key);
    const update = read(HOUSEHOLD_RULES).slice(read(HOUSEHOLD_RULES).indexOf(anchor));
    expect(update).toMatch(/allow update: if isAdmin\(householdId\)/);
  });
});

describe('the help, people and calendar tools', () => {
  it('are registered in the spec order with these scopes and hints', () => {
    const rows = [...HELP_TOOLS, ...PEOPLE_TOOLS, ...CALENDAR_TOOLS].map((tool) => [
      tool.name,
      tool.scope,
      tool.annotations.readOnlyHint,
      tool.annotations.destructiveHint,
      tool.annotations.idempotentHint,
    ]);
    expect(rows).toEqual([
      ['get_help', 'household:read', true, false, true],
      ['list_people', 'people:read', true, false, true],
      ['explain_access', 'people:read', true, false, true],
      ['update_member_profile', 'people:write', false, true, true],
      ['get_day', 'calendar:read', true, false, true],
      ['get_custody', 'people:read', true, false, true],
    ]);
  });
});
