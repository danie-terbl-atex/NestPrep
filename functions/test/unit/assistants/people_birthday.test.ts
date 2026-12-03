import { describe, expect, it } from 'vitest';

import {
  birthdayRowsOf,
  birthdayTitle,
} from '../../../src/assistants/mcp/tools/calendar/family_rows';
import {
  ageTurningIn,
  birthdayText,
  nextBirthday,
  occurrenceIn,
  occurrencesBetween,
  parseBirthday,
} from '../../../src/assistants/mcp/tools/people/birthday';
import { memberOf, roleOf } from '../../../src/assistants/mcp/tools/people/member_documents';

/**
 * A birthday read and kept the way the app's `Birthday` and
 * `selectBirthdayOccurrences` do (birthdays ADR-0001): both stored shapes,
 * 29 February kept on the 28th in a year without one, the age only when the
 * year is known, and a stored value that is not a birthday read as none.
 */

describe('a stored birthday', () => {
  it('reads both shapes, and writes them back as stored', () => {
    expect(parseBirthday('2019-03-14')).toEqual({ year: 2019, month: 3, day: 14 });
    expect(parseBirthday('--03-14')).toEqual({ year: null, month: 3, day: 14 });
    for (const stored of ['2019-03-14', '--03-14', '--02-29', '2016-02-29']) {
      const birthday = parseBirthday(stored);
      expect(birthday === null ? null : birthdayText(birthday)).toBe(stored);
    }
  });

  it('is no birthday when it is not a real day of that month, or not a string', () => {
    for (const stored of [
      '2019-02-29',
      '--02-30',
      '--13-01',
      '2019-3-14',
      '14 March',
      20190314,
      null,
    ]) {
      expect(parseBirthday(stored), String(stored)).toBeNull();
    }
  });
});

describe('the day it is kept on', () => {
  const leapling = { year: 2016, month: 2, day: 29 };

  it('29 February falls back to the 28th in a year without one, never into March', () => {
    expect(occurrenceIn(leapling, 2027)).toBe('2027-02-28');
    expect(occurrenceIn(leapling, 2028)).toBe('2028-02-29');
    expect(occurrencesBetween(leapling, '2027-02-01', '2027-03-31')).toEqual([
      { date: '2027-02-28', turning: 11 },
    ]);
  });

  it('turns an age only when the year is known, and never a negative one', () => {
    expect(ageTurningIn({ year: 2019, month: 3, day: 14 }, 2026)).toBe(7);
    expect(ageTurningIn({ year: null, month: 3, day: 14 }, 2026)).toBeNull();
    expect(ageTurningIn({ year: 2030, month: 3, day: 14 }, 2026)).toBeNull();
  });

  it('the next one is today when it is today, else the next year round', () => {
    const emma = { year: 2019, month: 3, day: 14 };
    expect(nextBirthday(emma, '2026-03-14')).toEqual({ date: '2026-03-14', turning: 7 });
    expect(nextBirthday(emma, '2026-03-15')).toEqual({ date: '2027-03-14', turning: 8 });
    expect(nextBirthday({ ...emma, year: null }, '2026-10-29')).toEqual({
      date: '2027-03-14',
      turning: null,
    });
  });

  it('a window across new year holds both years', () => {
    const nye = { year: null, month: 12, day: 31 };
    const nyd = { year: 2020, month: 1, day: 1 };
    expect(occurrencesBetween(nye, '2026-12-28', '2027-01-03')).toEqual([
      { date: '2026-12-31', turning: null },
    ]);
    expect(occurrencesBetween(nyd, '2026-12-28', '2027-01-03')).toEqual([
      { date: '2027-01-01', turning: 7 },
    ]);
  });
});

describe('the rows on a calendar', () => {
  it('by day, then name case-blind, then id, titled as the app titles them', () => {
    const members = [
      memberOf('m-2', { displayName: 'zoe', role: 'kid', birthday: '--05-01' }),
      memberOf('m-1', { displayName: 'Adam Smith', role: 'parent', birthday: '1990-05-01' }),
      memberOf('m-3', { displayName: 'Bea', role: 'kid', birthday: '2020-04-30' }),
      memberOf('m-4', { displayName: 'Nobody', role: 'kid' }),
    ];
    const rows = birthdayRowsOf(members, '2026-04-29', '2026-05-02');
    expect(rows.map((row) => [row.memberId, row.date, birthdayTitle(row)])).toEqual([
      ['m-3', '2026-04-30', 'Bea turns 6'],
      ['m-1', '2026-05-01', 'Adam turns 36'],
      ['m-2', '2026-05-01', 'zoe’s birthday'],
    ]);
  });
});

describe('a stored role', () => {
  it("reads as the app's MemberRole.fromName: member is a parent, an unknown name a carer", () => {
    expect(roleOf('member')).toBe('parent');
    expect(roleOf('admin')).toBe('admin');
    expect(roleOf('kid')).toBe('kid');
    expect(roleOf('wizard')).toBe('carer');
  });
});
