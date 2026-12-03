import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  KID_ROUTINE_PART_KEYS,
  KID_ROUTINE_SLOTS,
  KID_ROUTINE_STEP_KEYS,
  PART_TEXT_LIMIT,
  ROUTINE_KID_LIMIT,
  ROUTINE_MAX_POINTS,
  ROUTINE_NAME_LIMIT,
  ROUTINE_STEP_LIMIT,
  STEP_NOTE_LIMIT,
  STEP_PART_LIMIT,
  STEP_TITLE_LIMIT,
} from '../../../src/assistants/mcp/tools/stars/kid_routine_documents';
import {
  REWARD_COST_LIMIT,
  REWARD_ICONS,
  REWARD_TITLE_LIMIT,
} from '../../../src/assistants/mcp/tools/stars/rewards';
import {
  KID_ROUTINE_EDITABLE_KEYS,
  KID_ROUTINE_KEYS,
  KID_ROUTINE_TICK_KEYS,
  REWARD_EDITABLE_KEYS,
  REWARD_KEYS,
  REWARD_REQUEST_KEYS,
} from '../../../src/assistants/mcp/tools/stars/star_documents';

/**
 * What the stars tools write is read by Dart and judged by the rules
 * (assistants ADR-0005, ADR-0007), so this reads the generated Dart
 * converters and the rules partials and fails the day either stops
 * accepting a key a tool writes — the proof the app can still edit what an
 * assistant wrote. Subsets, not equality, where another branch is adding a
 * key (`inOrder` on a routine): a key the tool does not write is the app's.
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

/** The keys a generated `_$<Type>ToJson` writes. */
function dartStoredKeys(path: string, type: string): string[] {
  const body = new RegExp(`_\\$${type}ToJson\\([^)]*\\)\\s*=>([\\s\\S]*?)\\n\\s*};`).exec(
    read(path),
  );
  if (body?.[1] === undefined) throw new Error(`could not find _$${type}ToJson in ${path}`);
  return [...body[1].matchAll(/'([^']+)':/g)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]],
  );
}

/** The values of a generated `_$<Enum>EnumMap`. */
function dartEnumValues(path: string, type: string): string[] {
  const body = new RegExp(`const _\\$${type}EnumMap = \\{([\\s\\S]*?)\\};`).exec(read(path));
  if (body?.[1] === undefined) throw new Error(`could not find _$${type}EnumMap in ${path}`);
  return quoted(body[1]);
}

/** A `static const name = <int>;` on a Dart model. */
function dartLimit(path: string, name: string): number {
  const value = new RegExp(`static const ${name} = (\\d+);`).exec(read(path))?.[1];
  if (value === undefined) throw new Error(`no ${name} in ${path}`);
  return Number(value);
}

/** The list a rules partial hands `hasOnly(…)` or `onlyChanged(…)` after [anchor] and [then]. */
function rulesList(
  path: string,
  anchor: string,
  then: string,
  call: 'hasOnly' | 'onlyChanged',
): string[] {
  const source = read(path);
  const from = source.indexOf(anchor);
  if (from < 0) throw new Error(`no ${anchor} in ${path}`);
  const after = source.indexOf(then, from);
  if (after < 0) throw new Error(`no ${then} after ${anchor} in ${path}`);
  const list = new RegExp(`${call}\\(\\s*\\[([^\\]]*)\\]`).exec(source.slice(after));
  if (list?.[1] === undefined) throw new Error(`no ${call} after ${anchor} in ${path}`);
  return quoted(list[1]);
}

const REWARD_DART = 'app/lib/features/chore_points/model/reward.dart';
const REWARD_G = 'app/lib/features/chore_points/model/reward.g.dart';
const REQUEST_G = 'app/lib/features/chore_points/model/reward_request.g.dart';
const ROUTINE_DART = 'app/lib/features/kid_routines/model/kid_routine.dart';
const ROUTINE_G = 'app/lib/features/kid_routines/model/kid_routine.g.dart';
const STEP_G = 'app/lib/features/kid_routines/model/kid_routine_step.g.dart';
const TICK_G = 'app/lib/features/kid_routines/model/kid_routine_tick.g.dart';
const POINT_RULES = 'rules/firestore/household/chore_points.rules';
const ROUTINE_RULES = 'rules/firestore/household/kid_routines.rules';

describe('the reward an assistant writes is the one Dart stores and the rules accept', () => {
  it('a new reward has exactly the keys Reward.toJson writes', () => {
    expect(dartStoredKeys(REWARD_G, 'Reward').sort()).toEqual([...REWARD_KEYS].sort());
  });

  it("and exactly the rules' create list", () => {
    expect(rulesList(POINT_RULES, 'match /rewards/', 'allow create', 'hasOnly').sort()).toEqual(
      [...REWARD_KEYS].sort(),
    );
  });

  it("an edit moves only keys the rules' onlyChanged allows", () => {
    const allowed = rulesList(POINT_RULES, 'match /rewards/', 'allow update', 'onlyChanged');
    for (const key of REWARD_EDITABLE_KEYS) expect(allowed).toContain(key);
  });

  it('the icons are the Dart RewardIcon names, and the limits the Dart ones', () => {
    expect([...REWARD_ICONS]).toEqual(dartEnumValues(REWARD_G, 'RewardIcon'));
    expect(REWARD_COST_LIMIT).toBe(dartLimit(REWARD_DART, 'maxCost'));
    expect(REWARD_TITLE_LIMIT).toBe(dartLimit(REWARD_DART, 'maxTitleLength'));
  });
});

describe('the reward request an assistant writes is the four keys a client may write', () => {
  it('RewardRequest.toJson writes the same keys', () => {
    expect(dartStoredKeys(REQUEST_G, 'RewardRequest').sort()).toEqual(
      [...REWARD_REQUEST_KEYS].sort(),
    );
  });

  it("and they are the rules' create list, so no status or cost comes from the assistant", () => {
    const allowed = rulesList(POINT_RULES, 'match /rewardRequests/', 'allow create', 'hasOnly');
    for (const key of REWARD_REQUEST_KEYS) expect(allowed).toContain(key);
    expect(allowed).not.toContain('status');
    expect(allowed).not.toContain('cost');
  });
});

describe('the kid routine an assistant writes is the one Dart stores and the rules accept', () => {
  it('every key a new routine has is one KidRoutine.toJson writes', () => {
    const dart = dartStoredKeys(ROUTINE_G, 'KidRoutine');
    for (const key of KID_ROUTINE_KEYS) expect(dart).toContain(key);
  });

  it("and one the rules' create list allows", () => {
    const allowed = rulesList(ROUTINE_RULES, 'match /kidRoutines/', 'allow create', 'hasOnly');
    for (const key of KID_ROUTINE_KEYS) expect(allowed).toContain(key);
  });

  it("an edit moves only keys the rules' onlyChanged allows, never who made it", () => {
    const allowed = rulesList(ROUTINE_RULES, 'match /kidRoutines/', 'allow update', 'onlyChanged');
    for (const key of KID_ROUTINE_EDITABLE_KEYS) expect(allowed).toContain(key);
    expect(KID_ROUTINE_EDITABLE_KEYS).not.toContain('createdBy');
    expect(KID_ROUTINE_EDITABLE_KEYS).not.toContain('createdAt');
  });

  it('a step and a part carry only keys the Dart converters write', () => {
    expect(dartStoredKeys(STEP_G, 'KidRoutineStep').sort()).toEqual(
      [...KID_ROUTINE_STEP_KEYS].sort(),
    );
    expect(dartStoredKeys(STEP_G, 'KidRoutinePart').sort()).toEqual(
      [...KID_ROUTINE_PART_KEYS].sort(),
    );
  });

  it('a missing picture or note is left out, the way the Dart converters write it', () => {
    const source = read(STEP_G);
    expect(source).toMatch(/'picture': \?instance\.picture/);
    expect(source).toMatch(/'note': \?instance\.note/);
  });

  it('the slots are the Dart KidRoutineSlot names, and the limits the Dart ones', () => {
    expect([...KID_ROUTINE_SLOTS]).toEqual(dartEnumValues(ROUTINE_G, 'KidRoutineSlot'));
    const limits: [number, string][] = [
      [ROUTINE_NAME_LIMIT, 'nameLimit'],
      [ROUTINE_KID_LIMIT, 'kidLimit'],
      [ROUTINE_STEP_LIMIT, 'stepLimit'],
      [STEP_TITLE_LIMIT, 'stepTitleLimit'],
      [STEP_NOTE_LIMIT, 'noteLimit'],
      [STEP_PART_LIMIT, 'partLimit'],
      [PART_TEXT_LIMIT, 'partTextLimit'],
      [ROUTINE_MAX_POINTS, 'maxPoints'],
    ];
    for (const [ours, name] of limits) expect(ours, name).toBe(dartLimit(ROUTINE_DART, name));
  });
});

describe('the tick an assistant writes is the one Dart stores and the rules accept', () => {
  it('exactly the keys KidRoutineTick.toJson writes', () => {
    expect(dartStoredKeys(TICK_G, 'KidRoutineTick').sort()).toEqual(
      [...KID_ROUTINE_TICK_KEYS].sort(),
    );
  });

  it("and keys the rules' create-and-update list allows", () => {
    const allowed = rulesList(
      ROUTINE_RULES,
      'match /kidRoutineTicks/',
      'allow create, update',
      'hasOnly',
    );
    for (const key of KID_ROUTINE_TICK_KEYS) expect(allowed).toContain(key);
  });
});
