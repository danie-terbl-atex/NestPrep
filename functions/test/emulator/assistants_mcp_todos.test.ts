import { Timestamp } from 'firebase-admin/firestore';
import { beforeEach, describe, expect, it } from 'vitest';

import { ASSISTANT_SCOPES, type AssistantScope } from '../../src/assistants/assistant_scopes';
import { ASSISTANT_WRITES } from '../../src/assistants/mcp/activity_log';
import { TODO_TOOLS } from '../../src/assistants/mcp/tools/todos';
import { deleteTask, updateTask } from '../../src/assistants/mcp/tools/todos/change_task';
import { completeTask } from '../../src/assistants/mcp/tools/todos/complete_task';
import { createTask } from '../../src/assistants/mcp/tools/todos/create_task';
import { listTasks } from '../../src/assistants/mcp/tools/todos/list_tasks';
import {
  COMPLETION_KEYS,
  ROUTINE_KEYS,
  TASK_KEYS,
} from '../../src/assistants/mcp/tools/todos/todo_documents';
import {
  deleteTodoRoutine,
  listTodoRoutines,
  saveTodoRoutine,
} from '../../src/assistants/mcp/tools/todos/todo_routines';
import { rateLimitId } from '../../src/shared/rate_limit';
import { weeklyOn } from '../recurrence_shape';
import {
  EMMA,
  MIA,
  NOW,
  PAT,
  SAM,
  STRANGER,
  TODAY,
  acceptingOnly,
  bearer,
  exchange,
  givenTheOakStreetNest,
  modern,
  principalFor,
  rpc,
} from './assistants_mcp_fixture';
import {
  activity,
  givenCompletion,
  givenOakStreetTodos,
  givenRoutine,
  givenTask,
  household,
  stored,
} from './assistants_mcp_todos_fixture';
import { adminDb, clearFirestore } from './emulator_harness';

/**
 * The to-do tools against a real Firestore (assistants ADR-0007; todos
 * ADR-0001 to ADR-0003): what they write is the app's own task, routine and
 * completion, key for key, with one activity line beside it; what they refuse
 * is what the rules refuse — creator-or-admin, admin-only routines, starred
 * chores naming a child — and what only a server can.
 */

const sam = principalFor(SAM);
const pat = principalFor(PAT);
const TOKEN = 'npa_sam';

const NEW_TASK = {
  assignee_ids: [],
  points: 0,
  needs_approval: false,
  confirm_duplicate: false,
} as const;

async function givenClaim(completionId: string, status: 'pending' | 'awarded'): Promise<void> {
  const [taskId, occurrenceDate] = completionId.split('_');
  await household()
    .collection('pointClaims')
    .doc(completionId)
    .set({
      memberId: EMMA,
      taskId,
      occurrenceDate,
      title: 'Make your bed',
      points: 2,
      status,
      round: 0,
    });
}

beforeEach(async () => {
  await clearFirestore();
  await givenTheOakStreetNest();
  await givenOakStreetTodos();
});

describe('list_tasks', () => {
  it('one row per occurrence, on the routine’s schedule when there is one, with who did it', async () => {
    await givenCompletion('make-bed', '2026-10-28', SAM.member, EMMA);
    const answer = await listTasks.run(
      adminDb(),
      sam,
      { from: '2026-10-26', to: '2026-11-01' },
      NOW,
    );
    expect(answer.truncated).toBe(false);
    const rows = answer.occurrences.map((row) => `${row.date} ${row.task_id}`);
    expect(rows).toEqual([
      '2026-10-26 make-bed',
      '2026-10-27 bins',
      '2026-10-27 make-bed',
      '2026-10-28 make-bed',
      '2026-10-29 make-bed',
      '2026-10-30 dentist-forms',
      '2026-10-30 make-bed',
      '2026-10-31 fold-towels',
      '2026-10-31 make-bed',
      '2026-11-01 make-bed',
    ]);
    expect(answer.occurrences.find((row) => row.date === '2026-10-28')).toEqual({
      task_id: 'make-bed',
      date: '2026-10-28',
      title: 'Make your bed',
      note: null,
      assignee_ids: [EMMA],
      points: 2,
      needs_approval: true,
      picture: 'make-bed',
      routine: null,
      recurring: true,
      done: true,
      completed_by: SAM.member,
      completed_for: EMMA,
      created_by: SAM.member,
    });
    expect(answer.occurrences.find((row) => row.task_id === 'fold-towels')).toMatchObject({
      routine: { id: 'laundry', name: 'Laundry day' },
      assignee_ids: [PAT.member],
      recurring: true,
      done: false,
      completed_by: null,
    });
    expect(answer.occurrences.find((row) => row.task_id === 'dentist-forms')).toMatchObject({
      note: 'Blue folder',
      recurring: false,
    });
  });

  it('a task whose routine is gone falls back to its own due date', async () => {
    await household().collection('routines').doc('laundry').delete();
    const answer = await listTasks.run(
      adminDb(),
      sam,
      { from: '2026-10-15', to: '2026-11-01' },
      NOW,
    );
    const towels = answer.occurrences.filter((row) => row.task_id === 'fold-towels');
    expect(towels).toEqual([
      expect.objectContaining({
        date: '2026-10-20',
        routine: null,
        assignee_ids: [],
        recurring: false,
      }),
    ]);
  });

  it('filters by member, keeping what is for anyone', async () => {
    const answer = await listTasks.run(
      adminDb(),
      sam,
      { from: '2026-10-26', to: '2026-11-01', member_id: EMMA },
      NOW,
    );
    expect(new Set(answer.occurrences.map((row) => row.task_id))).toEqual(
      new Set(['make-bed', 'bins']),
    );
  });

  it('refuses a window over 62 days, one that runs backwards, and a member of another household', async () => {
    await expect(
      listTasks.run(adminDb(), sam, { from: '2026-10-01', to: '2026-12-02' }, NOW),
    ).rejects.toMatchObject({ reason: 'badWindow' });
    await expect(
      listTasks.run(adminDb(), sam, { from: '2026-10-02', to: '2026-10-01' }, NOW),
    ).rejects.toMatchObject({ reason: 'badWindow' });
    await expect(
      listTasks.run(
        adminDb(),
        sam,
        { from: '2026-10-26', to: '2026-11-01', member_id: STRANGER },
        NOW,
      ),
    ).rejects.toMatchObject({ reason: 'unknownMember' });
  });
});

describe('create_task', () => {
  it("writes exactly the app's task, in the caller's name and the server's time, due today by default", async () => {
    const answer = await createTask.run(
      adminDb(),
      pat,
      createTask.input.parse({ title: '  Buy stamps ', note: ' ' }),
      NOW,
    );
    const task = await stored('tasks', answer.task.id);
    expect(Object.keys(task ?? {}).sort()).toEqual(
      TASK_KEYS.filter((key) => key !== 'picture').sort(),
    );
    expect(task).toMatchObject({
      title: 'Buy stamps',
      note: null,
      dueDate: TODAY,
      recurrence: null,
      assigneeIds: [],
      createdBy: PAT.member,
      routineId: null,
      points: 0,
      needsApproval: false,
    });
    expect(task?.['createdAt']).toBeInstanceOf(Timestamp);
    expect(await activity()).toEqual([
      expect.objectContaining({
        tool: 'create_task',
        memberId: PAT.member,
        target: { kind: 'task', id: answer.task.id },
      }),
    ]);
  });

  it('a starred chore with a picture and a repeat, stored in the Dart shapes', async () => {
    const answer = await createTask.run(
      adminDb(),
      sam,
      {
        ...NEW_TASK,
        title: 'Feed the cat',
        due_date: '2026-11-02',
        recurrence: { frequency: 'weekly', interval: 1, weekdays: [5, 1], until: null },
        assignee_ids: [EMMA, EMMA],
        points: 3,
        needs_approval: true,
        picture: 'feed-pet',
      },
      NOW,
    );
    expect(await stored('tasks', answer.task.id)).toMatchObject({
      recurrence: weeklyOn([1, 5]),
      assigneeIds: [EMMA],
      points: 3,
      needsApproval: true,
      picture: 'feed-pet',
    });
  });

  it('a chore worth nothing has nothing to check; a starred one must name its child', async () => {
    const plain = await createTask.run(
      adminDb(),
      sam,
      { ...NEW_TASK, title: 'Water plants', needs_approval: true },
      NOW,
    );
    expect(await stored('tasks', plain.task.id)).toMatchObject({ needsApproval: false });
    await expect(
      createTask.run(adminDb(), sam, { ...NEW_TASK, title: 'Tidy room', points: 5 }, NOW),
    ).rejects.toMatchObject({ kind: 'badRequest', reason: 'starsNeedAssignee' });
    for (const points of [101, -1, 1.5]) {
      expect(createTask.input.safeParse({ title: 'x', points }).success, String(points)).toBe(
        false,
      );
    }
    expect(createTask.input.safeParse({ title: 'x', picture: 'Feed Pet' }).success).toBe(false);
  });

  it('a task in a routine takes no repeat, and the routine must exist', async () => {
    const answer = await createTask.run(
      adminDb(),
      sam,
      { ...NEW_TASK, title: 'Iron shirts', routine_id: 'laundry' },
      NOW,
    );
    expect(await stored('tasks', answer.task.id)).toMatchObject({
      routineId: 'laundry',
      recurrence: null,
    });
    await expect(
      createTask.run(
        adminDb(),
        sam,
        {
          ...NEW_TASK,
          title: 'Iron trousers',
          routine_id: 'laundry',
          recurrence: { frequency: 'daily', interval: 1, weekdays: [], until: null },
        },
        NOW,
      ),
    ).rejects.toMatchObject({ reason: 'recurrenceWithRoutine' });
    await expect(
      createTask.run(adminDb(), sam, { ...NEW_TASK, title: 'Iron', routine_id: 'nope' }, NOW),
    ).rejects.toMatchObject({ kind: 'notFound', reason: 'routineNotFound' });
  });

  it('refuses members of another household, a repeat ending before it starts, and an author it is told', async () => {
    await expect(
      createTask.run(adminDb(), sam, { ...NEW_TASK, title: 'x', assignee_ids: [STRANGER] }, NOW),
    ).rejects.toMatchObject({ reason: 'unknownMember' });
    await expect(
      createTask.run(
        adminDb(),
        sam,
        {
          ...NEW_TASK,
          title: 'x',
          due_date: '2026-11-10',
          recurrence: { frequency: 'daily', interval: 1, weekdays: [], until: '2026-11-01' },
        },
        NOW,
      ),
    ).rejects.toMatchObject({ reason: 'untilBeforeDate' });
    expect(createTask.input.safeParse({ title: 'x', createdBy: PAT.member }).success).toBe(false);
    expect((await household().collection('tasks').get()).size).toBe(4);
  });

  describe('the duplicate guard', () => {
    it('the same title, any case or spacing, on the same due date is possible_duplicate', async () => {
      await expect(
        createTask.run(
          adminDb(),
          sam,
          { ...NEW_TASK, title: 'dentist   FORMS', due_date: '2026-10-30' },
          NOW,
        ),
      ).rejects.toMatchObject({ kind: 'conflict', reason: 'possible_duplicate' });
    });

    it('a repeat that lands on the day counts, another day does not, and confirm writes it', async () => {
      await expect(
        createTask.run(
          adminDb(),
          sam,
          { ...NEW_TASK, title: 'Bins out', due_date: '2026-11-03' },
          NOW,
        ),
      ).rejects.toMatchObject({ reason: 'possible_duplicate' });
      await expect(
        createTask.run(
          adminDb(),
          sam,
          { ...NEW_TASK, title: 'Bins out', due_date: '2026-11-04' },
          NOW,
        ),
      ).resolves.toBeDefined();
      await expect(
        createTask.run(
          adminDb(),
          sam,
          { ...NEW_TASK, title: 'Bins out', due_date: '2026-11-03', confirm_duplicate: true },
          NOW,
        ),
      ).resolves.toBeDefined();
    });

    it('reaches the assistant through MCP as a tool error that says how to confirm', async () => {
      const call = modern('tools/call', {
        name: 'create_task',
        arguments: { title: 'Dentist forms', due_date: '2026-10-30' },
      });
      const reply = await exchange(acceptingOnly(TOKEN, sam), {
        body: call.body,
        headers: { ...call.headers, ...bearer(TOKEN) },
      });
      const result = rpc(reply).result as { isError: boolean; content: { text: string }[] };
      expect(result.isError).toBe(true);
      expect(result.content[0]?.text).toMatch(/^possible_duplicate: .*confirm_duplicate: true/);
    });
  });
});

describe('update_task', () => {
  it('the creator changes their own in only the keys that moved; a key another build wrote survives', async () => {
    await household().collection('tasks').doc('dentist-forms').update({ futureKey: 'kept' });
    const answer = await updateTask.run(
      adminDb(),
      pat,
      { task_id: 'dentist-forms', title: 'Dentist forms', due_date: '2026-11-02', note: null },
      NOW,
    );
    expect(answer.changed.sort()).toEqual(['dueDate', 'note']);
    expect(await stored('tasks', 'dentist-forms')).toMatchObject({
      title: 'Dentist forms',
      dueDate: '2026-11-02',
      note: null,
      futureKey: 'kept',
      createdBy: PAT.member,
    });
    expect(await activity()).toEqual([
      expect.objectContaining({
        tool: 'update_task',
        target: { kind: 'task', id: 'dentist-forms' },
      }),
    ]);
  });

  it('a parent who did not create it is refused; an admin may', async () => {
    await expect(
      updateTask.run(adminDb(), pat, { task_id: 'make-bed', title: 'Bed' }, NOW),
    ).rejects.toMatchObject({ kind: 'forbidden', reason: 'notTheCreator' });
    await updateTask.run(adminDb(), sam, { task_id: 'dentist-forms', title: 'Forms' }, NOW);
    expect(await stored('tasks', 'dentist-forms')).toMatchObject({ title: 'Forms' });
  });

  it('a picture taken off is deleted; stars to 0 drops the check; stars need a child', async () => {
    await updateTask.run(adminDb(), sam, { task_id: 'make-bed', picture: null, points: 0 }, NOW);
    const task = await stored('tasks', 'make-bed');
    expect(task).not.toHaveProperty('picture');
    expect(task).toMatchObject({ points: 0, needsApproval: false });
    await expect(
      updateTask.run(adminDb(), sam, { task_id: 'bins', points: 1 }, NOW),
    ).rejects.toMatchObject({ reason: 'starsNeedAssignee' });
  });

  it('into a routine clears its own repeat; a repeat on a routine task is refused', async () => {
    await updateTask.run(adminDb(), sam, { task_id: 'bins', routine_id: 'laundry' }, NOW);
    expect(await stored('tasks', 'bins')).toMatchObject({ routineId: 'laundry', recurrence: null });
    await expect(
      updateTask.run(
        adminDb(),
        sam,
        {
          task_id: 'fold-towels',
          recurrence: { frequency: 'daily', interval: 1, weekdays: [], until: null },
        },
        NOW,
      ),
    ).rejects.toMatchObject({ reason: 'recurrenceWithRoutine' });
    await expect(
      updateTask.run(adminDb(), sam, { task_id: 'bins', routine_id: 'nope' }, NOW),
    ).rejects.toMatchObject({ reason: 'routineNotFound' });
  });

  it('refuses an unknown id, an empty change, and members of another household', async () => {
    await expect(
      updateTask.run(adminDb(), sam, { task_id: 'nope', title: 'x' }, NOW),
    ).rejects.toMatchObject({ kind: 'notFound', reason: 'taskNotFound' });
    await expect(updateTask.run(adminDb(), sam, { task_id: 'bins' }, NOW)).rejects.toMatchObject({
      reason: 'nothingToChange',
    });
    await expect(
      updateTask.run(adminDb(), sam, { task_id: 'bins', assignee_ids: [STRANGER] }, NOW),
    ).rejects.toMatchObject({ reason: 'unknownMember' });
  });
});

describe('delete_task', () => {
  it('a parent who did not create it is refused; an admin deletes it, its completions stay', async () => {
    await givenCompletion('make-bed', '2026-10-28', SAM.member, EMMA);
    await expect(
      deleteTask.run(adminDb(), pat, { task_id: 'make-bed' }, NOW),
    ).rejects.toMatchObject({ reason: 'notTheCreator' });
    const answer = await deleteTask.run(adminDb(), sam, { task_id: 'make-bed' }, NOW);
    expect(answer).toMatchObject({ deleted: true, task_id: 'make-bed', title: 'Make your bed' });
    expect(answer.note).toMatch(/stars already earned/);
    expect(await stored('tasks', 'make-bed')).toBeUndefined();
    expect(await stored('taskCompletions', 'make-bed_2026-10-28')).toBeDefined();
    expect(await activity()).toEqual([
      expect.objectContaining({ tool: 'delete_task', target: { kind: 'task', id: 'make-bed' } }),
    ]);
  });

  it('the creator may delete their own; an unknown id is notFound', async () => {
    await deleteTask.run(adminDb(), pat, { task_id: 'dentist-forms' }, NOW);
    expect(await stored('tasks', 'dentist-forms')).toBeUndefined();
    await expect(deleteTask.run(adminDb(), sam, { task_id: 'nope' }, NOW)).rejects.toMatchObject({
      kind: 'notFound',
    });
  });
});

describe('complete_task', () => {
  const tick = { done: true } as const;

  it("an admin ticks a child's chore with exactly the app's completion, and is told the stars", async () => {
    const answer = await completeTask.run(
      adminDb(),
      sam,
      { ...tick, task_id: 'make-bed', date: TODAY, for_member_id: EMMA },
      NOW,
    );
    expect(answer).toEqual({
      task_id: 'make-bed',
      date: TODAY,
      done: true,
      changed: true,
      completed_for: EMMA,
      stars: 2,
    });
    const completion = await stored('taskCompletions', `make-bed_${TODAY}`);
    expect(Object.keys(completion ?? {}).sort()).toEqual([...COMPLETION_KEYS].sort());
    expect(completion).toMatchObject({
      taskId: 'make-bed',
      occurrenceDate: TODAY,
      completedBy: SAM.member,
      completedFor: EMMA,
    });
    expect(completion?.['completedAt']).toBeInstanceOf(Timestamp);
    expect(await activity()).toEqual([
      expect.objectContaining({
        tool: 'complete_task',
        target: { kind: 'taskCompletion', id: `make-bed_${TODAY}` },
      }),
    ]);
  });

  it('ticking again changes nothing; ticking for somebody else is a conflict', async () => {
    await completeTask.run(
      adminDb(),
      sam,
      { ...tick, task_id: 'make-bed', date: TODAY, for_member_id: EMMA },
      NOW,
    );
    await expect(
      completeTask.run(
        adminDb(),
        sam,
        { ...tick, task_id: 'make-bed', date: TODAY, for_member_id: EMMA },
        NOW,
      ),
    ).resolves.toMatchObject({ changed: false, stars: 0 });
    await givenTask('make-bed', {
      title: 'Make your bed',
      dueDate: '2026-10-01',
      recurrence: weeklyOn([1, 2, 3, 4, 5, 6, 7]),
      assigneeIds: [EMMA, MIA],
      createdBy: SAM.member,
      points: 2,
    });
    await expect(
      completeTask.run(
        adminDb(),
        sam,
        { ...tick, task_id: 'make-bed', date: TODAY, for_member_id: MIA },
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'conflict', reason: 'alreadyDone' });
    expect(await activity()).toHaveLength(1);
  });

  it('done: false deletes the completion and says the stars given go back; nothing to untick changes nothing', async () => {
    await givenCompletion('make-bed', TODAY, SAM.member, EMMA);
    await givenClaim(`make-bed_${TODAY}`, 'awarded');
    await expect(
      completeTask.run(adminDb(), pat, { task_id: 'make-bed', date: TODAY, done: false }, NOW),
    ).resolves.toMatchObject({ done: false, changed: true, stars: 2 });
    expect(await stored('taskCompletions', `make-bed_${TODAY}`)).toBeUndefined();
    await expect(
      completeTask.run(adminDb(), pat, { task_id: 'make-bed', date: TODAY, done: false }, NOW),
    ).resolves.toMatchObject({ changed: false });
  });

  it('an untick of a chore still waiting for its check says no stars go back', async () => {
    await givenCompletion('make-bed', TODAY, EMMA, EMMA);
    await givenClaim(`make-bed_${TODAY}`, 'pending');
    await expect(
      completeTask.run(adminDb(), sam, { task_id: 'make-bed', date: TODAY, done: false }, NOW),
    ).resolves.toMatchObject({ changed: true, stars: 0 });
  });

  it('unticks a day the schedule has since moved off, but never ticks one', async () => {
    await givenCompletion('bins', '2026-10-27', SAM.member, SAM.member);
    await household()
      .collection('tasks')
      .doc('bins')
      .update({ recurrence: { frequency: 'weekly', interval: 1, weekdays: [4], until: null } });
    await expect(
      completeTask.run(adminDb(), sam, { task_id: 'bins', date: '2026-10-27', done: false }, NOW),
    ).resolves.toMatchObject({ changed: true });
    await expect(
      completeTask.run(adminDb(), sam, { ...tick, task_id: 'bins', date: '2026-10-27' }, NOW),
    ).rejects.toMatchObject({ kind: 'badRequest', reason: 'notAnOccurrence' });
  });

  it('a completion it cannot read is not overwritten by a tick', async () => {
    await household()
      .collection('taskCompletions')
      .doc(`make-bed_${TODAY}`)
      .set({ taskId: 'make-bed', occurrenceDate: TODAY });
    await expect(
      completeTask.run(
        adminDb(),
        sam,
        { ...tick, task_id: 'make-bed', date: TODAY, for_member_id: EMMA },
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'conflict', reason: 'alreadyDone' });
    expect(await stored('taskCompletions', `make-bed_${TODAY}`)).toEqual({
      taskId: 'make-bed',
      occurrenceDate: TODAY,
    });
  });

  it('refuses the future, more than 7 days back, and a day it does not happen', async () => {
    const at = (date: string): Promise<unknown> =>
      completeTask.run(
        adminDb(),
        sam,
        { ...tick, task_id: 'make-bed', date, for_member_id: EMMA },
        NOW,
      );
    await expect(at('2026-10-30')).rejects.toMatchObject({ reason: 'inTheFuture' });
    await expect(at('2026-10-21')).rejects.toMatchObject({ reason: 'tooLongAgo' });
    await expect(at('2026-10-22')).resolves.toMatchObject({ changed: true });
    await expect(
      completeTask.run(adminDb(), sam, { ...tick, task_id: 'bins', date: '2026-10-28' }, NOW),
    ).rejects.toMatchObject({ reason: 'notAnOccurrence' });
  });

  it("a task in a routine is ticked on the routine's days, not its own due date", async () => {
    await givenRoutine('tidy', {
      name: 'Tidy Saturday',
      firstDate: '2026-10-24',
      recurrence: weeklyOn([6]),
    });
    await givenTask('tidy-toys', {
      title: 'Tidy toys',
      dueDate: '2026-10-28',
      createdBy: SAM.member,
      routineId: 'tidy',
    });
    await expect(
      completeTask.run(adminDb(), sam, { ...tick, task_id: 'tidy-toys', date: '2026-10-28' }, NOW),
    ).rejects.toMatchObject({ reason: 'notAnOccurrence' });
    await expect(
      completeTask.run(adminDb(), sam, { ...tick, task_id: 'tidy-toys', date: '2026-10-24' }, NOW),
    ).resolves.toMatchObject({ changed: true, completed_for: SAM.member, stars: 0 });
  });

  it('a parent ticks what is theirs or anyone’s, never for somebody else', async () => {
    await givenTask('call-school', {
      title: 'Call school',
      dueDate: TODAY,
      assigneeIds: [PAT.member],
      createdBy: SAM.member,
    });
    await expect(
      completeTask.run(adminDb(), pat, { ...tick, task_id: 'call-school', date: TODAY }, NOW),
    ).resolves.toMatchObject({ completed_for: PAT.member });
    await expect(
      completeTask.run(adminDb(), pat, { ...tick, task_id: 'bins', date: '2026-10-27' }, NOW),
    ).resolves.toMatchObject({ completed_for: PAT.member });
    await expect(
      completeTask.run(
        adminDb(),
        pat,
        { ...tick, task_id: 'make-bed', date: TODAY, for_member_id: EMMA },
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'forbidden', reason: 'adminOnly' });
    await expect(
      completeTask.run(adminDb(), pat, { ...tick, task_id: 'make-bed', date: TODAY }, NOW),
    ).rejects.toMatchObject({ kind: 'forbidden', reason: 'notYours' });
  });

  it('an admin ticks only for one of its assignees or a member of this household', async () => {
    await expect(
      completeTask.run(
        adminDb(),
        sam,
        { ...tick, task_id: 'make-bed', date: TODAY, for_member_id: MIA },
        NOW,
      ),
    ).rejects.toMatchObject({ reason: 'notAnAssignee' });
    await expect(
      completeTask.run(
        adminDb(),
        sam,
        { ...tick, task_id: 'bins', date: '2026-10-27', for_member_id: STRANGER },
        NOW,
      ),
    ).rejects.toMatchObject({ reason: 'unknownMember' });
    await expect(
      completeTask.run(adminDb(), sam, { ...tick, task_id: 'make-bed', date: TODAY }, NOW),
    ).resolves.toMatchObject({ completed_for: SAM.member, stars: 0 });
    await expect(
      completeTask.run(adminDb(), sam, { ...tick, task_id: 'nope', date: TODAY }, NOW),
    ).rejects.toMatchObject({ kind: 'notFound', reason: 'taskNotFound' });
  });

  it('60 writes an hour per connection, then rateLimited, before anything is written', async () => {
    await adminDb()
      .collection('rateLimits')
      .doc(rateLimitId(ASSISTANT_WRITES, sam.grantId))
      .set({
        rule: ASSISTANT_WRITES.name,
        windowStart: Timestamp.fromDate(new Date(NOW.getTime() - 60_000)),
        count: 60,
        expiresAt: Timestamp.fromDate(new Date(NOW.getTime() + 3_000_000)),
      });
    await expect(
      completeTask.run(
        adminDb(),
        sam,
        { ...tick, task_id: 'make-bed', date: TODAY, for_member_id: EMMA },
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'rateLimited' });
    expect(await stored('taskCompletions', `make-bed_${TODAY}`)).toBeUndefined();
  });
});

describe('list_todo_routines', () => {
  it('each routine by name, with its schedule, colour and the to-dos in it', async () => {
    await givenRoutine('bedtime', { name: 'Bedtime', firstDate: '2026-10-01', recurrence: null });
    expect(await listTodoRoutines.run(adminDb(), pat, {}, NOW)).toEqual({
      routines: [
        {
          id: 'bedtime',
          name: 'Bedtime',
          first_date: '2026-10-01',
          recurrence: null,
          default_assignee_ids: [],
          color: 'teal',
          tasks: [],
        },
        {
          id: 'laundry',
          name: 'Laundry day',
          first_date: '2026-10-31',
          recurrence: weeklyOn([6]),
          default_assignee_ids: [PAT.member],
          color: 'teal',
          tasks: [{ task_id: 'fold-towels', title: 'Fold towels' }],
        },
      ],
    });
  });
});

describe('save_todo_routine', () => {
  it("an admin adds one in exactly the app's keys, violet and from today by default", async () => {
    const answer = await saveTodoRoutine.run(adminDb(), sam, { name: 'School night' }, NOW);
    expect(answer.created).toBe(true);
    const routine = await stored('routines', answer.routine.id);
    expect(Object.keys(routine ?? {}).sort()).toEqual([...ROUTINE_KEYS].sort());
    expect(routine).toMatchObject({
      name: 'School night',
      firstDate: TODAY,
      recurrence: null,
      defaultAssigneeIds: [],
      color: 'violet',
      createdBy: SAM.member,
    });
    expect(routine?.['createdAt']).toBeInstanceOf(Timestamp);
    expect(await activity()).toEqual([
      expect.objectContaining({
        tool: 'save_todo_routine',
        target: { kind: 'todoRoutine', id: answer.routine.id },
      }),
    ]);
  });

  it('a parent who is not an admin is refused, and nothing is written', async () => {
    await expect(saveTodoRoutine.run(adminDb(), pat, { name: 'Mine' }, NOW)).rejects.toMatchObject({
      kind: 'forbidden',
      reason: 'adminOnly',
    });
    await expect(
      saveTodoRoutine.run(adminDb(), pat, { routine_id: 'laundry', name: 'Wash' }, NOW),
    ).rejects.toMatchObject({ reason: 'adminOnly' });
    expect((await household().collection('routines').get()).size).toBe(1);
  });

  it('a change moves only the keys asked for; a key another build wrote survives', async () => {
    await household().collection('routines').doc('laundry').update({ futureKey: 'kept' });
    const answer = await saveTodoRoutine.run(
      adminDb(),
      sam,
      {
        routine_id: 'laundry',
        name: 'Laundry day',
        recurrence: { frequency: 'weekly', interval: 1, weekdays: [7], until: null },
      },
      NOW,
    );
    expect(answer).toMatchObject({ created: false, changed: ['recurrence'] });
    expect(await stored('routines', 'laundry')).toMatchObject({
      recurrence: weeklyOn([7]),
      color: 'teal',
      futureKey: 'kept',
    });
  });

  it('refuses a new one with no name, an empty change, an unknown id, strangers and a bad repeat', async () => {
    await expect(saveTodoRoutine.run(adminDb(), sam, {}, NOW)).rejects.toMatchObject({
      reason: 'nameNeeded',
    });
    await expect(
      saveTodoRoutine.run(adminDb(), sam, { routine_id: 'laundry' }, NOW),
    ).rejects.toMatchObject({ reason: 'nothingToChange' });
    await expect(
      saveTodoRoutine.run(adminDb(), sam, { routine_id: 'nope', name: 'x' }, NOW),
    ).rejects.toMatchObject({ kind: 'notFound', reason: 'routineNotFound' });
    await expect(
      saveTodoRoutine.run(adminDb(), sam, { name: 'x', default_assignee_ids: [STRANGER] }, NOW),
    ).rejects.toMatchObject({ reason: 'unknownMember' });
    await expect(
      saveTodoRoutine.run(
        adminDb(),
        sam,
        {
          name: 'x',
          first_date: '2026-11-10',
          recurrence: { frequency: 'daily', interval: 1, weekdays: [], until: '2026-11-01' },
        },
        NOW,
      ),
    ).rejects.toMatchObject({ reason: 'untilBeforeDate' });
    expect(saveTodoRoutine.input.safeParse({ name: 'x', color: 'blue' }).success).toBe(false);
  });
});

describe('delete_todo_routine', () => {
  it('a parent is refused; an admin deletes the routine only, and its tasks fall back as in the app', async () => {
    await expect(
      deleteTodoRoutine.run(adminDb(), pat, { routine_id: 'laundry' }, NOW),
    ).rejects.toMatchObject({ reason: 'adminOnly' });
    const answer = await deleteTodoRoutine.run(adminDb(), sam, { routine_id: 'laundry' }, NOW);
    expect(answer).toEqual({
      deleted: true,
      routine_id: 'laundry',
      name: 'Laundry day',
      tasks_left: [{ task_id: 'fold-towels', title: 'Fold towels' }],
    });
    expect(await stored('routines', 'laundry')).toBeUndefined();
    expect(await stored('tasks', 'fold-towels')).toMatchObject({ routineId: 'laundry' });
    expect(await activity()).toEqual([
      expect.objectContaining({
        tool: 'delete_todo_routine',
        target: { kind: 'todoRoutine', id: 'laundry' },
      }),
    ]);
  });

  it('an unknown id is notFound', async () => {
    await expect(
      deleteTodoRoutine.run(adminDb(), sam, { routine_id: 'nope' }, NOW),
    ).rejects.toMatchObject({ kind: 'notFound' });
  });
});

describe('access to the to-do tools', () => {
  const ARGS: Record<string, unknown> = {
    list_tasks: { from: '2026-10-26', to: '2026-11-01' },
    create_task: { title: 'Bins' },
    update_task: { task_id: 'bins', title: 'x' },
    delete_task: { task_id: 'bins' },
    complete_task: { task_id: 'bins', date: '2026-10-27' },
    list_todo_routines: {},
    save_todo_routine: { name: 'x' },
    delete_todo_routine: { routine_id: 'laundry' },
  };

  it('are the eight the spec names, in its order, with its scopes and hints', () => {
    expect(
      TODO_TOOLS.map((tool) => [
        tool.name,
        tool.scope,
        tool.annotations.readOnlyHint,
        tool.annotations.destructiveHint,
      ]),
    ).toEqual([
      ['list_tasks', 'todos:read', true, false],
      ['create_task', 'todos:write', false, false],
      ['update_task', 'todos:write', false, true],
      ['delete_task', 'todos:write', false, true],
      ['complete_task', 'todos:write', false, true],
      ['list_todo_routines', 'todos:read', true, false],
      ['save_todo_routine', 'todos:write', false, true],
      ['delete_todo_routine', 'todos:write', false, true],
    ]);
  });

  for (const tool of TODO_TOOLS) {
    it(`${tool.name} without its scope is refused, and nothing is written`, async () => {
      const scopes = ASSISTANT_SCOPES.filter((scope) => scope !== tool.scope);
      await expect(
        tool.call(adminDb(), principalFor(SAM, scopes), ARGS[tool.name], NOW),
      ).rejects.toMatchObject({ kind: 'insufficientScope', scope: tool.scope });
      expect(await activity()).toEqual([]);
    });

    it(`${tool.name} for a parent whose todos level is none right now (off shift) is refused`, async () => {
      await household().update({ [`shiftOnly.${PAT.member}`]: true });
      await expect(tool.call(adminDb(), pat, ARGS[tool.name], NOW)).rejects.toMatchObject({
        kind: 'forbidden',
        reason: 'noAccess',
      });
    });
  }

  it('through MCP: 403 insufficient_scope naming todos:write', async () => {
    const call = modern('tools/call', { name: 'create_task', arguments: { title: 'x' } });
    const reply = await exchange(acceptingOnly(TOKEN, principalFor(SAM, ['todos:read'])), {
      body: call.body,
      headers: { ...call.headers, ...bearer(TOKEN) },
    });
    expect(reply.status).toBe(403);
    expect(reply.headers['www-authenticate']).toContain('scope="todos:write"');
  });

  it('through MCP: list_tasks answers with structuredContent; tools/list shows them only with the scope', async () => {
    const call = modern('tools/call', {
      name: 'list_tasks',
      arguments: { from: TODAY, to: TODAY },
    });
    const reply = await exchange(acceptingOnly(TOKEN, sam), {
      body: call.body,
      headers: { ...call.headers, ...bearer(TOKEN) },
    });
    const result = rpc(reply).result as {
      isError?: boolean;
      structuredContent: { occurrences: { task_id: string }[] };
    };
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent.occurrences.map((row) => row.task_id)).toEqual(['make-bed']);

    const names = async (scopes: readonly AssistantScope[]): Promise<string[]> => {
      const list = modern('tools/list');
      const listed = await exchange(acceptingOnly(TOKEN, principalFor(SAM, scopes)), {
        body: list.body,
        headers: { ...list.headers, ...bearer(TOKEN) },
      });
      return (rpc(listed).result as { tools: { name: string }[] }).tools.map((tool) => tool.name);
    };
    const todoNames = TODO_TOOLS.map((tool) => tool.name);
    expect(await names(['household:read', 'todos:read', 'todos:write'])).toEqual(
      expect.arrayContaining(todoNames),
    );
    expect(await names(['household:read', 'todos:read'])).toEqual(
      expect.arrayContaining(['list_tasks', 'list_todo_routines']),
    );
    expect(await names(['household:read', 'todos:read'])).not.toContain('create_task');
    expect(await names(['household:read'])).not.toContain('list_tasks');
  });
});
