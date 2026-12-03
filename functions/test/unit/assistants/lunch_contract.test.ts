import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  LUNCH_PACKED_KEYS,
  LUNCH_PANTRY_MOVED_KEYS,
  LUNCH_PICK_KEYS,
  LUNCH_PLAN_WRITTEN_KEYS,
  LUNCH_SLOTS,
  slotKeyOf,
} from '../../../src/assistants/mcp/tools/lunch/lunch_documents';
import { ALLERGENS } from '../../../src/plan_week/food_safety';

/**
 * What the lunch tools write is read by Dart and judged by the rules
 * (assistants ADR-0005, ADR-0007; lunch-box ADR-0001, ADR-0006): this reads
 * the generated Dart converters, the app's repository writes and the rules
 * partials, and fails the day any of them disagrees with the keys the tools
 * write — the proof the app can still edit what an assistant planned or
 * packed.
 */

const REPO = join(__dirname, '..', '..', '..', '..');

function read(path: string): string {
  return readFileSync(join(REPO, path), 'utf8');
}

function quoted(text: string): string[] {
  return [...text.matchAll(/'([^']+)'/g)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]],
  );
}

function dartStoredKeys(path: string, type: string): string[] {
  const source = read(path);
  const body = new RegExp(`_\\$${type}ToJson\\([^)]*\\)\\s*=>([\\s\\S]*?)\\n\\s*};`).exec(source);
  if (body?.[1] === undefined) throw new Error(`could not find _$${type}ToJson in ${path}`);
  return [...body[1].matchAll(/'([^']+)':/g)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]],
  );
}

function rulesList(path: string, anchor: string, call: 'hasOnly' | 'onlyChanged'): string[] {
  const source = read(path);
  const from = source.indexOf(anchor);
  if (from < 0) throw new Error(`no ${anchor} in ${path}`);
  const list = new RegExp(`${call}\\(\\s*\\[([^\\]]*)\\]`).exec(source.slice(from));
  if (list?.[1] === undefined) throw new Error(`no ${call} after ${anchor} in ${path}`);
  return quoted(list[1]);
}

function functionBody(path: string, name: string): string {
  const source = read(path);
  const from = source.indexOf(`function ${name}(`);
  if (from < 0) throw new Error(`no ${name} in ${path}`);
  const to = source.indexOf('\n}', from);
  return source.slice(from, to);
}

const MODEL = 'app/lib/features/lunch_box/model';
const LUNCH_RULES = 'rules/firestore/household/lunch_box.rules';
const CHECK_RULES = 'rules/firestore/household/lunch_box_checks.rules';
const PANTRY_RULES = 'rules/firestore/household/lunch_pantry.rules';
const PLAN_REPOSITORY = 'app/lib/features/lunch_box/data/firestore_lunch_repository.dart';
const PANTRY_REPOSITORY = 'app/lib/features/lunch_box/data/firestore_lunch_pantry_repository.dart';

const sorted = (keys: readonly string[]): string[] => [...keys].sort();

describe('the plan set_lunch_slots writes is the one Dart stores and the rules accept', () => {
  it('can read the generated Dart converter', () => {
    expect(dartStoredKeys(`${MODEL}/lunch_plan.g.dart`, 'LunchPlan')).toContain('slots');
  });

  it('every key written is one LunchPlan.toJson writes', () => {
    const dart = dartStoredKeys(`${MODEL}/lunch_plan.g.dart`, 'LunchPlan');
    for (const key of LUNCH_PLAN_WRITTEN_KEYS) expect(dart).toContain(key);
  });

  it("and one the rules' isLunchPlan allows", () => {
    const allowed = rulesList(LUNCH_RULES, 'function isLunchPlan(', 'hasOnly');
    for (const key of LUNCH_PLAN_WRITTEN_KEYS) expect(allowed).toContain(key);
  });

  it("an existing plan moves only slots, which the rules' update list holds", () => {
    const moved = LUNCH_PLAN_WRITTEN_KEYS.filter(
      (key) => !['childId', 'week', 'weekStart'].includes(key),
    );
    expect(moved).toEqual(['slots']);
    expect(rulesList(LUNCH_RULES, 'match /lunchPlans/{planId}', 'onlyChanged')).toContain('slots');
  });

  it('the plan write names the fields the app names: the three that make a plan, and slot keys', () => {
    const source = read(PLAN_REPOSITORY);
    for (const field of ['childId', 'week', 'weekStart']) {
      expect(source).toContain(`FieldPath(const ['${field}'])`);
    }
    expect(source).toContain('for (final key in values.keys) FieldPath([field, key])');
  });

  it("every slot key the tools make is one the rules' isLunchPlan names, and all of them", () => {
    const source = functionBody(LUNCH_RULES, 'isLunchPlan');
    const list = /get\('slots', \{\}\)\.keys\(\)\.hasOnly\(\[([^\]]*)\]/.exec(source)?.[1] ?? '';
    const made = [1, 2, 3, 4, 5].flatMap((day) => LUNCH_SLOTS.map((slot) => slotKeyOf(day, slot)));
    expect(sorted(quoted(list))).toEqual(sorted(made));
  });
});

describe('a compartment holds what LunchPick stores and the rules check', () => {
  it('LunchPick.toJson writes exactly the pick keys', () => {
    expect(sorted(dartStoredKeys(`${MODEL}/lunch_pick.g.dart`, 'LunchPick'))).toEqual(
      sorted(LUNCH_PICK_KEYS),
    );
  });

  it("the rules' isLunchPick and lunchPickIsSafe allow exactly those keys", () => {
    expect(sorted(rulesList(LUNCH_RULES, 'function isLunchPick(', 'hasOnly'))).toEqual(
      sorted(LUNCH_PICK_KEYS),
    );
    expect(sorted(rulesList(CHECK_RULES, 'function lunchPickIsSafe(', 'hasOnly'))).toEqual(
      sorted(LUNCH_PICK_KEYS),
    );
  });

  it('the allergen vocabulary is the one the rules hold', () => {
    const body = functionBody(LUNCH_RULES, 'isLunchAllergens');
    expect(sorted(quoted(body))).toEqual(sorted(ALLERGENS));
  });
});

describe('the safety check is the rules’ lunchAvoidFor, which the Admin SDK skips', () => {
  const avoid = functionBody(CHECK_RULES, 'lunchAvoidFor');

  it('avoids the allergies map’s codes', () => {
    expect(avoid).toContain("profile.get('allergies', {}).keys()");
  });

  it('and both nuts when an allergy to either, a nutFree diet or a nut-free school rules nuts out', () => {
    expect(avoid).toContain("allergens.hasAny(['peanut', 'treeNut'])");
    expect(avoid).toContain("profile.get('diet', []).hasAny(['nutFree'])");
    expect(avoid).toContain("lunchSchoolIsNutFree(householdId, profile.get('schoolId', null))");
    expect(avoid).toContain("allergens.concat(['peanut', 'treeNut'])");
  });

  it('a school counts only when it exists and says nutFree', () => {
    const school = functionBody(CHECK_RULES, 'lunchSchoolIsNutFree');
    expect(school).toContain('exists(');
    expect(school).toContain("get('nutFree', false) == true");
  });

  it('a child is a family profile marked isChild', () => {
    expect(functionBody(LUNCH_RULES, 'isLunchChild')).toContain("get('isChild', false) == true");
  });
});

describe('the packed day and the pantry mark_lunch_packed write are the app’s', () => {
  it('LunchPackedDay.toJson writes exactly the packed keys, and the rules allow exactly those', () => {
    expect(sorted(dartStoredKeys(`${MODEL}/lunch_packed_day.g.dart`, 'LunchPackedDay'))).toEqual(
      sorted(LUNCH_PACKED_KEYS),
    );
    expect(sorted(rulesList(PANTRY_RULES, 'function isLunchPackedDay(', 'hasOnly'))).toEqual(
      sorted(LUNCH_PACKED_KEYS),
    );
  });

  it('a pantry entry moves only keys LunchPantryEntry stores and the rules allow', () => {
    const dart = dartStoredKeys(`${MODEL}/lunch_pantry_entry.g.dart`, 'LunchPantryEntry');
    const allowed = rulesList(PANTRY_RULES, 'function isLunchPantryEntry(', 'hasOnly');
    for (const key of LUNCH_PANTRY_MOVED_KEYS) {
      expect(dart).toContain(key);
      expect(allowed).toContain(key);
    }
  });

  it("and they are the keys the app's markPacked batch moves, by increment", () => {
    const move = /void _move\([\s\S]*?\n {2}}\n/.exec(read(PANTRY_REPOSITORY))?.[0] ?? '';
    expect(move).toContain("'portions': FieldValue.increment(sign * count)");
    const moved = new Set<string>(LUNCH_PANTRY_MOVED_KEYS);
    expect(sorted(quoted(move).filter((key) => moved.has(key)))).toEqual(
      sorted(LUNCH_PANTRY_MOVED_KEYS),
    );
  });

  it('the packed record is never updated: the rules refuse it, so packing twice must not write', () => {
    const source = read(PANTRY_RULES);
    const packed = source.slice(source.indexOf('match /lunchPacked/'));
    expect(packed).toMatch(/allow update: if false;/);
  });
});
