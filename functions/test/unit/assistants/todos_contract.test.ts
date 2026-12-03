import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { FieldValue } from 'firebase-admin/firestore';
import { describe, expect, it } from 'vitest';

import { asTheAppSavesIt, scheduleOf } from '../../../src/assistants/mcp/tools/todos/todo_checks';
import {
  COMPLETION_KEYS,
  ROUTINE_COLORS,
  ROUTINE_EDITABLE_KEYS,
  ROUTINE_KEYS,
  TASK_EDITABLE_KEYS,
  TASK_KEYS,
  routineChanges,
  routineData,
  storedTodo,
  storedTodoRoutine,
  taskChanges,
  taskData,
  type RoutineFields,
  type TaskFields,
} from '../../../src/assistants/mcp/tools/todos/todo_documents';
import { taskPicture } from '../../../src/assistants/mcp/tools/todos/todo_inputs';
import { weeklyOn } from '../../recurrence_shape';

/**
 * What the to-do tools write is read by Dart and judged by the rules
 * (assistants ADR-0005, ADR-0007; todos ADR-0001 to ADR-0005), so the keys are
 * a contract between three languages. This reads the generated Dart
 * converters and the rules partial, and fails the day either disagrees with
 * the keys the tools write — which is what proves the app can still edit what
 * an assistant wrote.
 */

const REPO = join(__dirname, '..', '..', '..', '..');

function read(path: string): string {
  return readFileSync(join(REPO, path), 'utf8');
}

/** The keys a generated `_$<Type>ToJson` writes. */
function dartStoredKeys(path: string, type: string): string[] {
  const source = read(path);
  const body = new RegExp(`_\\$${type}ToJson\\([^)]*\\)\\s*=>([\\s\\S]*?)\\n\\s*};`).exec(source);
  if (body?.[1] === undefined) throw new Error(`could not find _$${type}ToJson in ${path}`);
  return [...body[1].matchAll(/'([^']+)':/g)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]],
  );
}

/** The list a rules partial hands `hasOnly(…)` or `onlyChanged(…)` after [anchor]. */
function rulesList(path: string, anchor: string, call: 'hasOnly' | 'onlyChanged'): string[] {
  const source = read(path);
  const from = source.indexOf(anchor);
  if (from < 0) throw new Error(`no ${anchor} in ${path}`);
  const list = new RegExp(`${call}\\(\\s*\\[([^\\]]*)\\]`).exec(source.slice(from));
  if (list?.[1] === undefined) throw new Error(`no ${call} after ${anchor} in ${path}`);
  return [...list[1].matchAll(/'([^']+)'/g)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]],
  );
}

const TASK_DART = 'app/lib/features/todos/model/task.g.dart';
const ROUTINE_DART = 'app/lib/features/todos/model/routine.g.dart';
const COMPLETION_DART = 'app/lib/features/todos/model/task_completion.g.dart';
const PALETTE_DART = 'app/lib/design/tokens/nest_member_palette.dart';
const TODOS_RULES = 'rules/firestore/household/todos.rules';

const sorted = (keys: readonly string[]): string[] => [...keys].sort();

const TASK: TaskFields = {
  title: 'Make your bed',
  note: null,
  dueDate: '2026-11-02',
  recurrence: null,
  assigneeIds: ['m-emma'],
  routineId: null,
  points: 2,
  needsApproval: false,
  picture: null,
};

const ROUTINE: RoutineFields = {
  name: 'Laundry day',
  firstDate: '2026-10-31',
  recurrence: weeklyOn([6]),
  defaultAssigneeIds: [],
  color: 'violet',
};

describe('the task an assistant writes is the one Dart stores and the rules accept', () => {
  it('can read the generated Dart converter', () => {
    expect(dartStoredKeys(TASK_DART, 'Task')).toContain('needsApproval');
  });

  it('every key Task.toJson writes, and no other', () => {
    expect(sorted(dartStoredKeys(TASK_DART, 'Task'))).toEqual(sorted(TASK_KEYS));
  });

  it("the rules' create list is the same keys", () => {
    expect(sorted(rulesList(TODOS_RULES, 'match /tasks/', 'hasOnly'))).toEqual(sorted(TASK_KEYS));
  });

  it("the keys an update may move are the rules' onlyChanged list exactly", () => {
    expect(sorted(rulesList(TODOS_RULES, 'match /tasks/', 'onlyChanged'))).toEqual(
      sorted(TASK_EDITABLE_KEYS),
    );
  });

  it('the written half is the editable keys; createdBy and createdAt are added once, at create', () => {
    const written = Object.keys(taskData({ ...TASK, picture: 'make-bed' }));
    expect(sorted([...written, 'createdBy', 'createdAt'])).toEqual(sorted(TASK_KEYS));
    for (const key of written) expect(TASK_EDITABLE_KEYS).toContain(key);
  });

  it('no picture is left out, never written as null, as Dart leaves it out', () => {
    expect(read(TASK_DART)).toMatch(/'picture': \?instance\.picture/);
    expect(taskData(TASK)).not.toHaveProperty('picture');
  });

  it('a picture taken off is deleted, the way the app’s edit does it', () => {
    const changes = taskChanges({ ...TASK, picture: 'make-bed' }, TASK);
    expect(Object.keys(changes)).toEqual(['picture']);
    expect(changes['picture']).toEqual(FieldValue.delete());
  });

  it('an update moves only the keys whose value changed, every one of them editable', () => {
    expect(taskChanges(TASK, TASK)).toEqual({});
    const changes = taskChanges(TASK, { ...TASK, title: 'Make the bed', points: 3 });
    expect(changes).toEqual({ title: 'Make the bed', points: 3 });
    const everything = taskChanges(TASK, {
      title: 'x',
      note: 'n',
      dueDate: '2026-11-03',
      recurrence: weeklyOn([1]),
      assigneeIds: ['m-mia'],
      routineId: 'r-1',
      points: 0,
      needsApproval: true,
      picture: 'make-bed',
    });
    expect(sorted(Object.keys(everything))).toEqual(sorted(TASK_EDITABLE_KEYS));
  });

  it('the picture id is the rules’ isTaskPicture pattern', () => {
    expect(read(TODOS_RULES)).toContain("value.matches('^[a-z0-9-]{1,48}$')");
    for (const id of ['make-bed', 'a', 'x'.repeat(48)])
      expect(taskPicture.safeParse(id).success).toBe(true);
    for (const id of ['', 'Make-Bed', 'make_bed', 'x'.repeat(49), 'make bed']) {
      expect(taskPicture.safeParse(id).success, id).toBe(false);
    }
  });

  it("the stars bounds are the rules' choreStarsAreValid", () => {
    const rules = read('rules/firestore/household/chore_points.rules');
    expect(rules).toContain('points >= 0 && points <= 100');
    expect(rules).toContain('(points == 0 || data.assigneeIds.size() > 0)');
  });
});

describe('the routine an assistant writes is the one Dart stores and the rules accept', () => {
  it('every key Routine.toJson writes, and no other', () => {
    expect(sorted(dartStoredKeys(ROUTINE_DART, 'Routine'))).toEqual(sorted(ROUTINE_KEYS));
  });

  it("the rules' create and update lists", () => {
    expect(sorted(rulesList(TODOS_RULES, 'match /routines/', 'hasOnly'))).toEqual(
      sorted(ROUTINE_KEYS),
    );
    expect(sorted(rulesList(TODOS_RULES, 'match /routines/', 'onlyChanged'))).toEqual(
      sorted(ROUTINE_EDITABLE_KEYS),
    );
  });

  it('the written half is the editable keys, and an update only what moved', () => {
    expect(sorted(Object.keys(routineData(ROUTINE)))).toEqual(sorted(ROUTINE_EDITABLE_KEYS));
    expect(routineChanges(ROUTINE, { ...ROUTINE, color: 'teal' })).toEqual({ color: 'teal' });
  });

  it('a colour is a MemberColor name, every one of them', () => {
    const enumBody = /enum MemberColor \{([^;]*);/.exec(read(PALETTE_DART))?.[1] ?? '';
    const names = enumBody
      .split(',')
      .map((name) => name.trim())
      .filter((name) => name.length > 0);
    expect(names).toEqual([...ROUTINE_COLORS]);
  });
});

describe('the completion an assistant writes is the one Dart stores and the rules accept', () => {
  it('every key TaskCompletion.toJson writes, and the rules allow', () => {
    expect(sorted(dartStoredKeys(COMPLETION_DART, 'TaskCompletion'))).toEqual(
      sorted(COMPLETION_KEYS),
    );
    expect(sorted(rulesList(TODOS_RULES, 'match /taskCompletions/', 'hasOnly'))).toEqual(
      sorted(COMPLETION_KEYS),
    );
  });

  it('the id is {taskId}_{date}, as the rules demand', () => {
    expect(read(TODOS_RULES)).toContain(
      "request.resource.data.taskId + '_' + request.resource.data.occurrenceDate",
    );
  });
});

describe('a task as the app saves it, and reads its schedule', () => {
  it('a chore worth nothing has nothing to check; a task in a routine keeps no repeat', () => {
    expect(asTheAppSavesIt({ ...TASK, points: 0, needsApproval: true }).needsApproval).toBe(false);
    expect(asTheAppSavesIt({ ...TASK, needsApproval: true }).needsApproval).toBe(true);
    expect(
      asTheAppSavesIt({ ...TASK, routineId: 'r-1', recurrence: weeklyOn([1]) }).recurrence,
    ).toBeNull();
    expect(asTheAppSavesIt({ ...TASK, recurrence: weeklyOn([1]) }).recurrence).toEqual(
      weeklyOn([1]),
    );
  });

  const stored = storedTodo.parse({
    title: 'Fold towels',
    dueDate: '2026-10-20',
    recurrence: null,
    assigneeIds: [],
    routineId: 'r-1',
    createdBy: 'm-sam',
  });
  const routine = storedTodoRoutine.parse({
    name: 'Laundry day',
    firstDate: '2026-10-31',
    recurrence: weeklyOn([6]),
    defaultAssigneeIds: ['m-pat'],
  });

  it("a routine's schedule and default assignees win while it exists", () => {
    expect(scheduleOf(stored, routine)).toEqual({
      firstDate: '2026-10-31',
      rule: weeklyOn([6]),
      assigneeIds: ['m-pat'],
    });
    expect(scheduleOf({ ...stored, assigneeIds: ['m-emma'] }, routine).assigneeIds).toEqual([
      'm-emma',
    ]);
  });

  it('a routine that is gone leaves the task on its own schedule', () => {
    expect(scheduleOf(stored, undefined)).toEqual({
      firstDate: '2026-10-20',
      rule: null,
      assigneeIds: [],
    });
  });

  it('a routine stored without a colour reads as violet, the Dart default', () => {
    expect(routine.color).toBe('violet');
    expect(read(ROUTINE_DART)).toContain('MemberColor.violet');
  });
});
