import { describe, expect, it } from 'vitest';

import { pickupsBetween } from '../../../src/assistants/mcp/tools/nanny/nanny_schedule';
import { checklistAfter } from '../../../src/assistants/mcp/tools/nanny/nanny_setup';
import { progressByMoment } from '../../../src/assistants/mcp/tools/nanny/nanny_shift';

/**
 * The nanny tools' pure decisions (assistants ADR-0007; nanny-hub ADR-0001,
 * ADR-0005): the school runs a window holds once changes are applied, a
 * shift's progress per moment, and the ids a saved checklist keeps.
 */

const run = (
  childId: string,
  weekday: number,
  memberId: string | null,
  personId: string | null,
): {
  childId: string;
  weekday: number;
  memberId: string | null;
  personId: string | null;
  atMinute: number;
  place: string;
} => ({
  childId,
  weekday,
  memberId,
  personId,
  atMinute: 900,
  place: 'School gate',
});

describe('pickupsBetween', () => {
  it('expands each weekly run to its dates in the window', () => {
    const pickups = pickupsBetween(
      '2026-10-26',
      '2026-11-01',
      [run('m-emma', 4, 'm-pat', null)],
      [],
    );
    expect(pickups).toEqual([
      {
        date: '2026-10-29',
        childId: 'm-emma',
        personId: null,
        memberId: 'm-pat',
        atMinute: 900,
        place: 'School gate',
        note: null,
        changed: false,
      },
    ]);
  });

  it("puts a one-off change in place of that child's run, and only that day", () => {
    const pickups = pickupsBetween(
      '2026-10-29',
      '2026-11-05',
      [run('m-emma', 4, 'm-pat', null), run('m-mia', 4, 'm-pat', null)],
      [
        {
          childId: 'm-emma',
          date: '2026-10-29',
          personId: 'p-gogo',
          memberId: null,
          atMinute: 960,
          note: 'Gogo today',
        },
      ],
    );
    expect(pickups.map((p) => [p.date, p.childId, p.personId ?? p.memberId, p.changed])).toEqual([
      ['2026-10-29', 'm-mia', 'm-pat', false],
      ['2026-10-29', 'm-emma', 'p-gogo', true],
      ['2026-11-05', 'm-emma', 'm-pat', false],
      ['2026-11-05', 'm-mia', 'm-pat', false],
    ]);
  });

  it('a change naming nobody means nobody collects; one with no usual run still shows', () => {
    const pickups = pickupsBetween(
      '2026-10-29',
      '2026-10-30',
      [run('m-emma', 4, 'm-pat', null)],
      [
        {
          childId: 'm-emma',
          date: '2026-10-29',
          personId: null,
          memberId: null,
          atMinute: null,
          note: null,
        },
        {
          childId: 'm-mia',
          date: '2026-10-30',
          personId: null,
          memberId: 'm-sam',
          atMinute: 780,
          note: null,
        },
      ],
    );
    expect(pickups).toHaveLength(2);
    expect(pickups[0]).toMatchObject({
      childId: 'm-emma',
      personId: null,
      memberId: null,
      changed: true,
    });
    expect(pickups[1]).toMatchObject({ childId: 'm-mia', memberId: 'm-sam', place: null });
  });
});

describe('progressByMoment', () => {
  it("counts each moment's ticks against the items it still has, every moment listed", () => {
    expect(
      progressByMoment(
        { arrival: [{ id: 'a' }, { id: 'b' }], bedtime: [{ id: 'c' }] },
        { 'arrival:a': true, 'arrival:gone': true, 'bedtime:c': false },
      ),
    ).toEqual([
      { moment: 'arrival', ticked: 1, total: 2 },
      { moment: 'afterSchool', ticked: 0, total: 0 },
      { moment: 'dinner', ticked: 0, total: 0 },
      { moment: 'bedtime', ticked: 0, total: 1 },
      { moment: 'beforeLeaving', ticked: 0, total: 0 },
    ]);
  });
});

describe('checklistAfter', () => {
  let next = 0;
  const newId = (): string => `new${String(++next)}`;

  it('keeps the ids of items kept, and gives new items fresh ones', () => {
    next = 0;
    expect(
      checklistAfter(
        [{ id: 'x' }, { id: 'y' }],
        [{ text: 'Shoes off' }, { id: 'y', text: 'Bath' }],
        newId,
      ),
    ).toEqual([
      { id: 'new1', text: 'Shoes off' },
      { id: 'y', text: 'Bath' },
    ]);
  });

  it('refuses an id the checklist does not have, or one named twice', () => {
    expect(() => checklistAfter([{ id: 'x' }], [{ id: 'z', text: 'a' }], newId)).toThrow(
      /current id/,
    );
    expect(() =>
      checklistAfter(
        [{ id: 'x' }],
        [
          { id: 'x', text: 'a' },
          { id: 'x', text: 'b' },
        ],
        newId,
      ),
    ).toThrow(/current id/);
  });
});
