import { Timestamp, type DocumentReference, type Firestore } from 'firebase-admin/firestore';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import { ASSISTANT_SCOPES } from '../../src/assistants/assistant_scopes';
import { CHECKLIST_KEYS } from '../../src/assistants/mcp/tools/nanny/nanny_documents';
import { getNannySchedule } from '../../src/assistants/mcp/tools/nanny/nanny_schedule';
import { getNannySetup, setNannyChecklist } from '../../src/assistants/mcp/tools/nanny/nanny_setup';
import { getNannyShift } from '../../src/assistants/mcp/tools/nanny/nanny_shift';
import {
  EMMA,
  HOUSEHOLD,
  NOMSA,
  NOW,
  PAT,
  SAM,
  THANDI,
  acceptingOnly,
  bearer,
  exchange,
  modern,
  principalFor,
  rpc,
} from './assistants_mcp_fixture';
import {
  ENDED_SHIFT,
  NEVER_READ,
  OPEN_SHIFT,
  givenOakStreetHomeCare,
  givenOakStreetNannyHub,
  givenTheFlags,
} from './assistants_mcp_home_care_fixture';
import { adminDb, clearFirestore } from './emulator_harness';

/**
 * The nanny-hub tools against a real Firestore (assistants ADR-0007;
 * nanny-hub ADR-0001 to ADR-0006): what a carer is told, the schedule and the
 * shift, read through the allow-list — the fixture plants a marker word in
 * everything off it, and no answer may carry one — and the one write, a
 * moment's checklist, exactly as the app saves it.
 */

const household = (): DocumentReference => adminDb().collection('households').doc(HOUSEHOLD);
const checklist = (moment: string): DocumentReference =>
  household().collection('nannyChecklists').doc(moment);
const sam = principalFor(SAM);

function expectNothingOffLimits(answer: unknown): void {
  const text = JSON.stringify(answer);
  for (const word of NEVER_READ) expect(text, word).not.toContain(word);
}

async function activity(): Promise<{ tool: string; kind: string; id: string }[]> {
  const lines = await household().collection('assistantActivity').get();
  return lines.docs.map((doc) => {
    const target = doc.get('target') as { kind: string; id: string };
    return { tool: doc.get('tool') as string, kind: target.kind, id: target.id };
  });
}

type GetAllSpy = MockInstance<Firestore['getAll']>;

function spyOnGetAll(): GetAllSpy {
  return vi.spyOn(adminDb(), 'getAll');
}

/** The read options each `getAll` of [collection]'s documents was given. */
function getAllOptionsFor(spy: GetAllSpy, collection: string): unknown[] {
  return spy.mock.calls
    .filter((call) => {
      const first = call[0];
      return first !== undefined && 'parent' in first && first.parent.id === collection;
    })
    .map((call) => call.at(-1));
}

beforeEach(async () => {
  await clearFirestore();
  await givenOakStreetHomeCare();
  await givenOakStreetNannyHub();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('get_nanny_setup', () => {
  it("gives each child's card, the guide, the rules and every moment's checklist, without photos", async () => {
    const setup = await getNannySetup.run(adminDb(), sam, {}, NOW);
    expect(setup.child_cards).toEqual([
      {
        child_id: EMMA,
        child: 'Emma',
        routines: [
          { label: 'Nap', time: '13:00', note: 'With the lights off' },
          { label: 'Bath', time: null, note: null },
        ],
        comfort_items: ['Blue bunny'],
        settling: 'Sing to her',
        good_to_know: null,
      },
    ]);
    expect(setup.house_guide).toEqual([
      { id: 'spot-nappies', title: 'Nappies', note: 'Top shelf' },
    ]);
    expect(setup.house_rules).toEqual([{ id: 'rule-screens', text: 'No screens after six' }]);
    expect(setup.checklists.map((each) => [each.moment, each.items.length])).toEqual([
      ['arrival', 2],
      ['afterSchool', 0],
      ['dinner', 0],
      ['bedtime', 1],
      ['beforeLeaving', 0],
    ]);
    expectNothingOffLimits(setup);
  });
});

describe('get_nanny_shift', () => {
  it("is the open shift: who, since when, and each moment's progress against the checklist now", async () => {
    const answer = await getNannyShift.run(adminDb(), sam, {}, NOW);
    expect(answer.shifts).toHaveLength(1);
    expect(answer.shifts[0]).toMatchObject({
      id: OPEN_SHIFT,
      carer_id: NOMSA.member,
      carer: 'Nomsa',
      open: true,
      started_date: '2026-10-29',
      started_time: '08:15',
      ended_date: null,
      summary: null,
    });
    expect(answer.shifts[0]?.checklist[0]).toEqual({ moment: 'arrival', ticked: 1, total: 2 });
    expectNothingOffLimits(answer);
  });

  it('gives every carer on shift at once, earliest start first', async () => {
    await household()
      .collection('nannyShifts')
      .doc('nanny-shift-second')
      .set({
        carerMemberId: PAT.member,
        startedBy: SAM.member,
        startedAt: Timestamp.fromDate(new Date('2026-10-29T05:30:00Z')),
        endedAt: null,
        endedBy: null,
        status: 'open',
        ticks: { 'bedtime:b1': true },
      });
    const answer = await getNannyShift.run(adminDb(), sam, {}, NOW);
    expect(
      answer.shifts.map((shift) => [shift.id, shift.carer, shift.open, shift.started_time]),
    ).toEqual([
      ['nanny-shift-second', 'Pat', true, '07:30'],
      [OPEN_SHIFT, 'Nomsa', true, '08:15'],
    ]);
    expect(answer.shifts[0]?.checklist[3]).toEqual({ moment: 'bedtime', ticked: 1, total: 1 });
  });

  it("with nobody on shift, the last one with its summary's counts and never its moments", async () => {
    await household().collection('nannyShifts').doc(OPEN_SHIFT).delete();
    const spy = spyOnGetAll();
    const answer = await getNannyShift.run(adminDb(), sam, {}, NOW);
    expect(answer.shifts).toHaveLength(1);
    expect(answer.shifts[0]).toMatchObject({
      id: ENDED_SHIFT,
      open: false,
      ended_date: '2026-10-27',
      ended_time: '17:00',
      summary: {
        entry_count: 3,
        counts: { meal: 2, incident: 1 },
        checklist_ticked: 3,
        checklist_total: 3,
      },
    });
    expectNothingOffLimits(answer);
    expect(getAllOptionsFor(spy, 'nannyShiftSummaries')).toEqual([
      { fieldMask: ['counts', 'entryCount', 'checklist'] },
    ]);
  });

  it('is empty when there has never been a shift', async () => {
    for (const id of [OPEN_SHIFT, ENDED_SHIFT]) {
      await household().collection('nannyShifts').doc(id).delete();
    }
    expect(await getNannyShift.run(adminDb(), sam, {}, NOW)).toEqual({ shifts: [] });
  });
});

describe('get_nanny_schedule', () => {
  it('gives bookings in the window and school runs with the change applied, first names only', async () => {
    const answer = await getNannySchedule.run(
      adminDb(),
      sam,
      { from: '2026-10-29', to: '2026-11-05' },
      NOW,
    );
    expect(answer.bookings).toEqual([
      {
        id: 'booking-1',
        carer_id: NOMSA.member,
        carer: 'Nomsa',
        start_date: '2026-10-30',
        start_time: '07:00',
        end_date: '2026-10-30',
        end_time: '17:00',
        note: 'Half day at school',
      },
    ]);
    expect(answer.pickups).toEqual([
      {
        date: '2026-10-29',
        child_id: EMMA,
        child: 'Emma',
        collected_by: 'Gogo',
        collector: 'pickup_person',
        time: '16:00',
        place: null,
        note: 'Gogo today',
        changed: true,
      },
      {
        date: '2026-11-05',
        child_id: EMMA,
        child: 'Emma',
        collected_by: 'Pat',
        collector: 'member',
        time: '15:00',
        place: 'School gate',
        note: null,
        changed: false,
      },
    ]);
    expectNothingOffLimits(answer);
  });

  it("reads only a pickup person's name", async () => {
    const spy = spyOnGetAll();
    await getNannySchedule.run(adminDb(), sam, { from: '2026-10-29', to: '2026-10-29' }, NOW);
    expect(getAllOptionsFor(spy, 'nannyPickupPeople')).toEqual([{ fieldMask: ['name'] }]);
  });

  it('a stored person id that cannot name a document leaves that collector unnamed, not the schedule broken', async () => {
    await household().collection('nannySchoolRuns').doc(`${EMMA}_5`).set({
      childId: EMMA,
      weekday: 5,
      personId: 'people/elsewhere',
      memberId: null,
      atMinute: 840,
      place: null,
      updatedBy: SAM.member,
      updatedAt: Timestamp.now(),
    });
    const answer = await getNannySchedule.run(
      adminDb(),
      sam,
      { from: '2026-10-29', to: '2026-10-30' },
      NOW,
    );
    expect(
      answer.pickups.map((pickup) => [pickup.date, pickup.collected_by, pickup.collector]),
    ).toEqual([
      ['2026-10-29', 'Gogo', 'pickup_person'],
      ['2026-10-30', null, 'pickup_person'],
    ]);
  });

  it('leaves bookings out while shift-only access is switched off in the app', async () => {
    await givenTheFlags({ nannyShiftOnly: false });
    const answer = await getNannySchedule.run(
      adminDb(),
      sam,
      { from: '2026-10-29', to: '2026-11-05' },
      NOW,
    );
    expect(answer.bookings).toEqual([]);
    expect(answer.pickups).toHaveLength(2);
  });

  it('leaves school runs out while pickups are switched off in the app', async () => {
    await givenTheFlags({ nannyPickups: false });
    const answer = await getNannySchedule.run(
      adminDb(),
      sam,
      { from: '2026-10-29', to: '2026-11-05' },
      NOW,
    );
    expect(answer.pickups).toEqual([]);
    expect(answer.bookings).toHaveLength(1);
  });

  it('refuses a window backwards or longer than 31 days, and a day that is not one', async () => {
    for (const window of [
      { from: '2026-10-29', to: '2026-10-28' },
      { from: '2026-10-01', to: '2026-11-01' },
    ]) {
      await expect(getNannySchedule.run(adminDb(), sam, window, NOW)).rejects.toMatchObject({
        kind: 'badRequest',
        reason: 'badWindow',
      });
    }
    expect(getNannySchedule.input.safeParse({ from: '2026-02-30', to: '2026-03-01' }).success).toBe(
      false,
    );
  });
});

describe('set_nanny_checklist', () => {
  it("writes the whole moment as the app's saveChecklist does, keeping a kept item's id", async () => {
    const answer = await setNannyChecklist.run(
      adminDb(),
      sam,
      setNannyChecklist.input.parse({
        moment: 'arrival',
        items: [{ text: 'Shoes off' }, { id: 'a1', text: 'Wash hands well' }],
      }),
      NOW,
    );
    const stored = (await checklist('arrival').get()).data() ?? {};
    expect(Object.keys(stored).sort()).toEqual([...CHECKLIST_KEYS].sort());
    expect(stored['updatedBy']).toBe(SAM.member);
    expect(stored['updatedAt']).toBeInstanceOf(Timestamp);
    const items = stored['items'] as { id: string; text: string }[];
    expect(items[1]).toEqual({ id: 'a1', text: 'Wash hands well' });
    expect(items[0]?.text).toBe('Shoes off');
    expect(items[0]?.id).toMatch(/^[A-Za-z0-9]{20}$/);
    expect(answer.checklist.items).toEqual(items);
    expect(await activity()).toEqual([
      { tool: 'set_nanny_checklist', kind: 'nannyChecklist', id: 'arrival' },
    ]);
  });

  it('starts a moment that had no checklist, and an empty list clears one', async () => {
    await setNannyChecklist.run(
      adminDb(),
      sam,
      setNannyChecklist.input.parse({ moment: 'dinner', items: [{ text: 'Wipe the table' }] }),
      NOW,
    );
    expect((await checklist('dinner').get()).get('items')).toHaveLength(1);
    await setNannyChecklist.run(adminDb(), sam, { moment: 'bedtime', items: [] }, NOW);
    expect((await checklist('bedtime').get()).get('items')).toEqual([]);
  });

  it('refuses an id the moment does not have, one named twice, too many items and a made-up moment', async () => {
    for (const items of [
      [{ id: 'b1', text: 'Brush teeth' }],
      [
        { id: 'a1', text: 'x' },
        { id: 'a1', text: 'y' },
      ],
    ]) {
      await expect(
        setNannyChecklist.run(adminDb(), sam, { moment: 'arrival', items }, NOW),
      ).rejects.toMatchObject({ kind: 'badRequest', reason: 'unknownItemId' });
    }
    expect(
      setNannyChecklist.input.safeParse({
        moment: 'arrival',
        items: Array.from({ length: 21 }, (_, n) => ({ text: `Item ${String(n)}` })),
      }).success,
    ).toBe(false);
    expect(setNannyChecklist.input.safeParse({ moment: 'lunch', items: [] }).success).toBe(false);
    expect(
      setNannyChecklist.input.safeParse({ moment: 'arrival', items: [{ text: 'x'.repeat(81) }] })
        .success,
    ).toBe(false);
    expect((await checklist('arrival').get()).get('items')).toHaveLength(2);
    expect(await activity()).toEqual([]);
  });

  it('a helper or a carer is refused', async () => {
    for (const person of [THANDI, NOMSA]) {
      await expect(
        setNannyChecklist.run(
          adminDb(),
          principalFor(person),
          { moment: 'arrival', items: [] },
          NOW,
        ),
      ).rejects.toMatchObject({ kind: 'forbidden', reason: 'familyOnly' });
    }
  });
});

describe('through the MCP handler', () => {
  it('the setup answers as structured content', async () => {
    const call = modern('tools/call', { name: 'get_nanny_setup', arguments: {} });
    const reply = await exchange(acceptingOnly('t', sam), {
      body: call.body,
      headers: { ...call.headers, ...bearer('t') },
    });
    expect(reply.status).toBe(200);
    const result = rpc(reply).result as { structuredContent: { house_rules: unknown[] } };
    expect(result.structuredContent.house_rules).toHaveLength(1);
    expectNothingOffLimits(result);
  });

  it('a checklist write without nanny:write is 403 insufficient_scope, and nothing moves', async () => {
    const readOnly = principalFor(
      SAM,
      ASSISTANT_SCOPES.filter((scope) => scope !== 'nanny:write'),
    );
    const call = modern('tools/call', {
      name: 'set_nanny_checklist',
      arguments: { moment: 'arrival', items: [] },
    });
    const reply = await exchange(acceptingOnly('t', readOnly), {
      body: call.body,
      headers: { ...call.headers, ...bearer('t') },
    });
    expect(reply.status).toBe(403);
    expect(reply.headers['www-authenticate']).toContain('scope="nanny:write"');
    expect((await checklist('arrival').get()).get('items')).toHaveLength(2);
  });
});
