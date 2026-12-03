import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { addDays } from '../../../src/calendar_sync/zoned_time';
import {
  custodyDaysBetween,
  custodySidesBetween,
  type CustodyScheduleShape,
} from '../../../src/assistants/mcp/tools/calendar/custody_days';
import type { Side } from '../../../src/coparent/schedule_schema';

/**
 * The TypeScript `custodyDaysBetween` against the Dart one (household
 * ADR-0004, assistants ADR-0007): every case of
 * `app/test/features/two_homes/model/custody_schedule_test.dart`, same inputs,
 * same outputs. The schedules are built the way `CustodyPresets.fromCycle`
 * builds them, and each expectation is checked to still be the one the Dart
 * test makes, so the two ports cannot drift apart unnoticed.
 */

const DART_TEST = join(
  __dirname,
  '../../../../app/test/features/two_homes/model/custody_schedule_test.dart',
);
const dart = readFileSync(DART_TEST, 'utf8').replace(/\s+/g, '');

function dartSays(fragment: string): void {
  expect(dart, fragment).toContain(fragment.replace(/\s+/g, ''));
}

const MONDAY = '2026-09-28';
const a: Side = 'a';
const b: Side = 'b';
const other = (side: Side): Side => (side === a ? b : a);

/** `CustodyPresets.fromCycle`: one block per home per week, from the cycle's Monday. */
function fromCycle(days: readonly Side[], startsOn = MONDAY): CustodyScheduleShape {
  const weeks = Math.floor(days.length / 7);
  const blocks: { side: Side; weekOffset: number; weekdays: number[] }[] = [];
  for (let week = 0; week < weeks; week++) {
    for (const side of [a, b]) {
      const weekdays = [1, 2, 3, 4, 5, 6, 7].filter(
        (weekday) => days[week * 7 + weekday - 1] === side,
      );
      if (weekdays.length > 0) blocks.push({ side, weekOffset: week, weekdays });
    }
  }
  return { startsOn, cycleWeeks: weeks, blocks };
}

function alternatingWeeks(first: Side, switchWeekday = 1): CustodyScheduleShape {
  const week = (home: Side): Side[] =>
    [1, 2, 3, 4, 5, 6, 7].map((weekday) => (weekday < switchWeekday ? other(home) : home));
  return fromCycle([...week(first), ...week(other(first))]);
}

/** The Dart fixtures' schedule: alternating weeks from a, changing on Friday at 17:00. */
const fixtureSchedule = alternatingWeeks(a, 5);

function sidesOf(schedule: CustodyScheduleShape, days = 14): (Side | undefined)[] {
  const sides = custodySidesBetween(
    schedule,
    {},
    schedule.startsOn,
    addDays(schedule.startsOn, days - 1),
  );
  return Array.from({ length: days }, (_, day) => sides[addDays(schedule.startsOn, day)]);
}

describe('the presets, expanded as the Dart expands them', () => {
  it('alternating weeks changing on Monday is a week in each home', () => {
    dartSays('expect(sidesOf(schedule), [...List.filled(7, a), ...List.filled(7, b)]);');
    expect(sidesOf(alternatingWeeks(a))).toEqual([
      ...Array<Side>(7).fill(a),
      ...Array<Side>(7).fill(b),
    ]);
  });

  it('alternating weeks changing on Friday moves the change there', () => {
    dartSays('expect(sidesOf(fixtureSchedule), [ b, b, b, b, a, a, a, a, a, a, a, b, b, b, ]);');
    expect(sidesOf(fixtureSchedule)).toEqual([b, b, b, b, a, a, a, a, a, a, a, b, b, b]);
  });

  it('2-2-3 is two, two, three and then the other way round', () => {
    const week = (home: Side): Side[] => [home, home, other(home), other(home), home, home, home];
    dartSays('expect(sidesOf(schedule), [a, a, b, b, a, a, a, b, b, a, a, b, b, b]);');
    expect(sidesOf(fromCycle([...week(a), ...week(b)]))).toEqual([
      a,
      a,
      b,
      b,
      a,
      a,
      a,
      b,
      b,
      a,
      a,
      b,
      b,
      b,
    ]);
  });

  it('every other weekend keeps the weekdays in one home', () => {
    const days: Side[] = [
      ...[1, 2, 3, 4, 5, 6, 7].map((weekday) => (weekday >= 5 ? b : a)),
      ...Array<Side>(7).fill(a),
    ];
    dartSays('expect(sidesOf(schedule), [a, a, a, a, b, b, b, a, a, a, a, a, a, a]);');
    expect(sidesOf(fromCycle(days))).toEqual([a, a, a, a, b, b, b, a, a, a, a, a, a, a]);
  });

  it('a custom fortnight is exactly what was tapped', () => {
    const days: Side[] = [a, b, a, b, a, b, a, b, a, b, a, b, a, b];
    dartSays('final days = [a, b, a, b, a, b, a, b, a, b, a, b, a, b];');
    expect(sidesOf(fromCycle(days))).toEqual(days);
  });
});

describe('the blocks are the recurrence model', () => {
  it('the cycle repeats for ever: week three is week one again', () => {
    dartSays('from: monday.addDays(14 * 20),');
    const start = addDays(MONDAY, 14 * 20);
    const far = custodySidesBetween(fixtureSchedule, {}, start, addDays(start, 13));
    expect(Array.from({ length: 14 }, (_, day) => far[addDays(start, day)])).toEqual(
      sidesOf(fixtureSchedule),
    );
  });

  it('nothing before the schedule starts', () => {
    dartSays('expect(before, isEmpty);');
    expect(
      Object.keys(
        custodySidesBetween(fixtureSchedule, {}, addDays(MONDAY, -7), addDays(MONDAY, -1)),
      ).length,
    ).toBe(0);
  });
});

describe('days and handovers', () => {
  it('a handover is the day the home changes', () => {
    dartSays('[CalendarDate(2026, 10, 2), CalendarDate(2026, 10, 9)],');
    const days = custodyDaysBetween(fixtureSchedule, {}, MONDAY, addDays(MONDAY, 13));
    expect(days.filter((day) => day.isHandover).map((day) => day.date)).toEqual([
      '2026-10-02',
      '2026-10-09',
    ]);
    expect(days).toHaveLength(14);
  });

  it('the first day of a window is a handover when it should be', () => {
    dartSays('expect(days.single.isHandover, isTrue); expect(days.single.side, a);');
    expect(custodyDaysBetween(fixtureSchedule, {}, '2026-10-02', '2026-10-02')).toEqual([
      { date: '2026-10-02', side: a, isHandover: true },
    ]);
  });

  it('an accepted swap wins over the schedule, and moves the handovers', () => {
    dartSays("overrides: const {'2026-10-09': 'a', '2026-10-10': 'a'},");
    dartSays('expect([for (final day in days) day.side], [a, a, a, b]);');
    const days = custodyDaysBetween(
      fixtureSchedule,
      { '2026-10-09': 'a', '2026-10-10': 'a' },
      '2026-10-08',
      '2026-10-11',
    );
    expect(days.map((day) => day.side)).toEqual([a, a, a, b]);
    expect(days.filter((day) => day.isHandover).map((day) => day.date)).toEqual(['2026-10-11']);
  });

  it('an override this build cannot read is ignored, not guessed', () => {
    dartSays("overrides: const {'2026-10-09': 'c', 'not-a-date': 'a'},");
    const sides = custodySidesBetween(
      fixtureSchedule,
      { '2026-10-09': 'c', 'not-a-date': 'a', '2026-10-10': 7 },
      '2026-10-09',
      '2026-10-09',
    );
    expect(Object.values(sides)).toEqual([b]);
  });

  it('upcoming handovers are the next few, and a schedule that never changes has none', () => {
    dartSays('CalendarDate(2026, 10, 2), CalendarDate(2026, 10, 9), CalendarDate(2026, 10, 16),');
    const coming = custodyDaysBetween(fixtureSchedule, {}, MONDAY, addDays(MONDAY, 84))
      .filter((day) => day.isHandover)
      .slice(0, 3)
      .map((day) => day.date);
    expect(coming).toEqual(['2026-10-02', '2026-10-09', '2026-10-16']);
    const never = fromCycle(Array<Side>(14).fill(a));
    expect(
      custodyDaysBetween(never, {}, MONDAY, addDays(MONDAY, 84)).some((day) => day.isHandover),
    ).toBe(false);
  });

  it('a window that ends before it starts has no days', () => {
    dartSays('from: monday.addDays(3), to: monday,');
    expect(custodySidesBetween(fixtureSchedule, {}, addDays(MONDAY, 3), MONDAY)).toEqual({});
    expect(custodyDaysBetween(fixtureSchedule, {}, addDays(MONDAY, 3), MONDAY)).toEqual([]);
  });
});
