import { describe, expect, it } from 'vitest';

import { jobWindow } from '../../../src/assistants/mcp/tools/home_care/cleaning_jobs';
import {
  cadenceRule,
  ticksAfter,
} from '../../../src/assistants/mcp/tools/home_care/cleaning_routines';
import {
  homeCareLevelOf,
  stepsAfter,
} from '../../../src/assistants/mcp/tools/home_care/home_care_checks';
import { unboughtLineNamed } from '../../../src/assistants/mcp/tools/home_care/home_products';
import type { HouseholdDocument } from '../../../src/household/documents';

/**
 * The home-care tools' pure decisions (assistants ADR-0007; home-care
 * ADR-0001, ADR-0004, ADR-0005, household ADR-0003): the ids new steps get,
 * who may be given a job, the rhythm a new routine starts with, what a tick
 * leaves, the window a job list covers, and when a stock mark adds a line.
 */

describe('stepsAfter', () => {
  it("numbers new steps the app's way", () => {
    expect(stepsAfter([], [{ text: 'Wipe' }, { text: 'Dry' }], 's')).toEqual([
      { id: 's1', text: 'Wipe' },
      { id: 's2', text: 'Dry' },
    ]);
    expect(stepsAfter([], [{ text: 'Counters' }], 'i')).toEqual([{ id: 'i1', text: 'Counters' }]);
  });

  it('keeps a step by its id and never gives a new one a removed id', () => {
    const current = [
      { id: 's1', text: 'Wipe' },
      { id: 's2', text: 'Dry' },
    ];
    expect(stepsAfter(current, [{ id: 's2', text: 'Dry well' }, { text: 'Polish' }], 's')).toEqual([
      { id: 's2', text: 'Dry well' },
      { id: 's3', text: 'Polish' },
    ]);
  });

  it('refuses an id that is not a current step, or one named twice', () => {
    expect(() => stepsAfter([{ id: 's1', text: 'a' }], [{ id: 's9', text: 'b' }], 's')).toThrow(
      /current id/,
    );
    expect(() =>
      stepsAfter(
        [{ id: 's1', text: 'a' }],
        [
          { id: 's1', text: 'a' },
          { id: 's1', text: 'b' },
        ],
        's',
      ),
    ).toThrow(/current id/);
  });
});

describe('homeCareLevelOf', () => {
  const household: HouseholdDocument = {
    name: 'Oak',
    timeZone: 'Africa/Johannesburg',
    members: { 'uid-sam': 'admin', 'uid-thandi': 'helper', 'uid-old': 'helper', 'uid-kid': 'kid' },
    access: {
      'uid-thandi': { homeCare: 'own' },
      'uid-kid': { homeCare: 'none' },
    },
  };
  const member = (
    role: string,
    claimedBy: string | null,
    access?: unknown,
  ): { displayName: string; role: string; claimedBy: string | null; access: unknown } => ({
    displayName: 'X',
    role,
    claimedBy,
    access,
  });

  it('a claimed member by their account: family edits, a grant says what it says', () => {
    expect(homeCareLevelOf(household, member('admin', 'uid-sam'))).toBe('edit');
    expect(homeCareLevelOf(household, member('helper', 'uid-thandi'))).toBe('own');
    expect(homeCareLevelOf(household, member('kid', 'uid-kid'))).toBe('none');
  });

  it('a helper claimed before grants existed keeps edit; an account that left has none', () => {
    expect(homeCareLevelOf(household, member('helper', 'uid-old'))).toBe('edit');
    expect(homeCareLevelOf(household, member('helper', 'uid-gone'))).toBe('none');
  });

  it("an unclaimed profile by its own grant, or its role's defaults", () => {
    expect(homeCareLevelOf(household, member('helper', null))).toBe('own');
    expect(homeCareLevelOf(household, member('parent', null))).toBe('edit');
    expect(homeCareLevelOf(household, member('kid', null))).toBe('none');
    expect(homeCareLevelOf(household, member('carer', null))).toBe('none');
    expect(homeCareLevelOf(household, member('carer', null, { homeCare: 'view' }))).toBe('view');
    expect(homeCareLevelOf(household, member('helper', null, { homeCare: 'none' }))).toBe('none');
  });
});

describe('cadenceRule', () => {
  it("starts each cadence on the app's rhythm", () => {
    expect(cadenceRule('daily', '2026-10-29')).toEqual({
      frequency: 'weekly',
      interval: 1,
      weekdays: [1, 2, 3, 4, 5],
      until: null,
    });
    expect(cadenceRule('weekly', '2026-10-29').weekdays).toEqual([4]);
    expect(cadenceRule('deepClean', '2026-10-29')).toEqual({
      frequency: 'monthly',
      interval: 1,
      weekdays: [],
      until: null,
    });
  });
});

describe('ticksAfter', () => {
  const items = ['i1', 'i2', 'i3'];

  it('ticks and unticks the items named, in routine order, leaving the rest', () => {
    expect(ticksAfter(items, ['i3'], ['i1'], true)).toEqual(['i1', 'i3']);
    expect(ticksAfter(items, ['i1', 'i3'], ['i3'], false)).toEqual(['i1']);
  });

  it('none named means every item', () => {
    expect(ticksAfter(items, ['i2'], [], true)).toEqual(items);
    expect(ticksAfter(items, items, [], false)).toEqual([]);
  });

  it('drops a stale tick for an item the routine no longer has', () => {
    expect(ticksAfter(items, ['gone', 'i2'], ['i1'], true)).toEqual(['i1', 'i2']);
  });
});

describe('jobWindow', () => {
  const today = '2026-10-29';

  it('with no ends, two weeks behind today to a month ahead', () => {
    expect(jobWindow(today, undefined, undefined)).toEqual({
      from: '2026-10-15',
      to: '2026-11-28',
    });
  });

  it('a to alone takes its from from it, even a to before today', () => {
    expect(jobWindow(today, undefined, '2026-10-01')).toEqual({
      from: '2026-08-18',
      to: '2026-10-01',
    });
  });

  it('a from alone takes its to from it, and both given are kept', () => {
    expect(jobWindow(today, '2026-12-01', undefined)).toEqual({
      from: '2026-12-01',
      to: '2027-01-14',
    });
    expect(jobWindow(today, '2026-10-01', '2026-10-02')).toEqual({
      from: '2026-10-01',
      to: '2026-10-02',
    });
  });
});

describe('unboughtLineNamed', () => {
  it("matches an unbought line by the grocery list's normalised name", () => {
    expect(unboughtLineNamed([{ name: '  blue   SPRAY', boughtBy: null }], 'Blue spray')).toBe(
      true,
    );
    expect(unboughtLineNamed([{ name: 'Blue spray' }], 'Blue spray')).toBe(true);
  });

  it('a bought line, another name, or a line with no name does not count', () => {
    expect(
      unboughtLineNamed(
        [
          { name: 'Blue spray', boughtBy: 'm-pat' },
          { name: 'Jik', boughtBy: null },
          { name: 7, boughtBy: null },
        ],
        'Blue spray',
      ),
    ).toBe(false);
    expect(unboughtLineNamed([], 'Blue spray')).toBe(false);
  });
});
