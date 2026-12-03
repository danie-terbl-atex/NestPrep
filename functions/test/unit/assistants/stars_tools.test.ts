import { describe, expect, it } from 'vitest';

import { refusePoints } from '../../../src/chore_points/errors';
import { AssistantRefusal } from '../../../src/assistants/principal';
import {
  inStarWindow,
  nextIdIn,
  pictureId,
  storedKidRoutine,
  toToolKidRoutine,
  weekdaysOf,
  weeklyOn,
  withoutEmpty,
} from '../../../src/assistants/mcp/tools/stars/kid_routine_documents';
import { asAssistantRefusal } from '../../../src/assistants/mcp/tools/stars/star_documents';

/**
 * The pure rules behind the stars tools (assistants ADR-0007,
 * kid-routines ADR-0001): ids numbered as the app numbers them, days read as
 * the app's draft reads them, the window a tick may still earn in, and the
 * shared chore-points refusals said the way a tool says them.
 */

describe('nextIdIn numbers a new step or part the way the app does', () => {
  it('one past the count, skipping ids already taken', () => {
    expect(nextIdIn('s', new Set())).toBe('s1');
    expect(nextIdIn('s', new Set(['s1', 's2']))).toBe('s3');
    expect(nextIdIn('s', new Set(['s1', 's3']))).toBe('s4');
    expect(nextIdIn('p', new Set(['x']))).toBe('p2');
  });

  it('and keeps what it handed out, so two new steps never share one', () => {
    const used = new Set(['s1']);
    expect([nextIdIn('s', used), nextIdIn('s', used)]).toEqual(['s2', 's3']);
  });
});

describe('weekdaysOf reads days the way KidRoutineDraft does', () => {
  it("a weekly rule's days, sorted", () => {
    expect(weekdaysOf({ firstDate: '2026-12-01', recurrence: weeklyOn([5, 1, 3]) })).toEqual([
      1, 3, 5,
    ]);
  });

  it("a weekly rule with none, a one-off: the first day's weekday; a daily rule: every day", () => {
    expect(weekdaysOf({ firstDate: '2026-12-03', recurrence: weeklyOn([]) })).toEqual([4]);
    expect(weekdaysOf({ firstDate: '2026-12-06', recurrence: null })).toEqual([7]);
    expect(
      weekdaysOf({
        firstDate: '2026-12-03',
        recurrence: { frequency: 'daily', interval: 1, weekdays: [], until: null },
      }),
    ).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('weeklyOn is the rule the app saves: weekly, every week, days once and sorted, no end', () => {
    expect(weeklyOn([3, 1, 3])).toEqual({
      frequency: 'weekly',
      interval: 1,
      weekdays: [1, 3],
      until: null,
    });
  });
});

describe('inStarWindow is today and the seven days behind it', () => {
  it.each([
    ['2026-12-03', 'ok'],
    ['2026-11-26', 'ok'],
    ['2026-11-25', 'tooLongAgo'],
    ['2026-12-04', 'future'],
  ])('%s → %s', (date, expected) => {
    expect(inStarWindow(date, '2026-12-03')).toBe(expected);
  });
});

describe('a stored step', () => {
  it('leaves out a missing picture or note, and keeps every other key', () => {
    expect(
      withoutEmpty({ id: 's1', title: 'Teeth', picture: null, note: undefined, x: 1 }),
    ).toEqual({ id: 's1', title: 'Teeth', x: 1 });
    expect(withoutEmpty({ id: 's1', picture: 'brush-teeth', note: 'Two minutes' })).toEqual({
      id: 's1',
      picture: 'brush-teeth',
      note: 'Two minutes',
    });
  });

  it('a picture id is a library slug', () => {
    for (const id of ['brush-teeth', 'get-dressed', 'bed2'])
      expect(pictureId.safeParse(id).success).toBe(true);
    for (const id of ['Brush teeth', '-teeth', 'teeth-', 'https://x.test/a.png', ''])
      expect(pictureId.safeParse(id).success, id).toBe(false);
  });
});

describe('toToolKidRoutine', () => {
  const routine = storedKidRoutine.parse({
    name: 'School morning',
    slot: 'morning',
    kidIds: ['m-emma'],
    firstDate: '2026-11-30',
    recurrence: weeklyOn([1, 2, 3, 4, 5]),
    finishBy: 450,
    points: 3,
    steps: [
      {
        id: 's1',
        title: 'Pack bag',
        parts: [
          { id: 'p1', text: 'Lunch box', weekdays: [] },
          { id: 'p2', text: 'Swimming bag', weekdays: [3] },
        ],
      },
    ],
  });

  it('marks each part for the weekday asked about, and the routine for the day', () => {
    const wednesday = toToolKidRoutine('r1', routine, '2026-12-02');
    expect(wednesday.on_date).toBe(true);
    expect(wednesday.finish_by).toBe('07:30');
    expect(wednesday.steps[0]?.parts.map((part) => part.on_date)).toEqual([true, true]);
    const thursday = toToolKidRoutine('r1', routine, '2026-12-03');
    expect(thursday.steps[0]?.parts.map((part) => part.on_date)).toEqual([true, false]);
    expect(toToolKidRoutine('r1', routine, '2026-12-05').on_date).toBe(false);
  });
});

describe('asAssistantRefusal', () => {
  it.each([
    ['claimNotFound', 'notFound'],
    ['requestNotFound', 'notFound'],
    ['alreadySettled', 'conflict'],
    ['notFamily', 'forbidden'],
  ] as const)('%s becomes a %s refusal', (reason, kind) => {
    const refusal = asAssistantRefusal(refusePoints(reason));
    expect(refusal).toBeInstanceOf(AssistantRefusal);
    expect(refusal).toMatchObject({ kind, reason });
  });

  it('passes anything else on untouched', () => {
    const error = new Error('boom');
    expect(asAssistantRefusal(error)).toBe(error);
  });
});
