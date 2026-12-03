import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { beforeEach, describe, expect, it } from 'vitest';

import { ASSISTANT_SCOPES, type AssistantScope } from '../../src/assistants/assistant_scopes';
import { getCustody } from '../../src/assistants/mcp/tools/calendar/get_custody';
import { createEvent } from '../../src/assistants/mcp/tools/create_event';
import { listEvents } from '../../src/assistants/mcp/tools/list_events';
import {
  EMMA,
  HOUSEHOLD,
  NOW,
  PAT,
  SAM,
  acceptingOnly,
  bearer,
  exchange,
  givenTheOakStreetNest,
  modern,
  principalFor,
  rpc,
} from './assistants_mcp_fixture';
import {
  LINK,
  MEDICINE,
  REQUEST_NOTE,
  SYNCED_TITLE,
  givenTwoHomes,
} from './assistants_mcp_custody_fixture';
import { adminDb, clearFirestore } from './emulator_harness';

/**
 * The calendar's v2 reads against a real Firestore (assistants ADR-0007):
 * `list_events` unchanged unless asked for more, birthdays and the two-homes
 * schedule as rows only for a connection allowed family details, synced
 * calendars never, every event however many there are; and `get_custody`
 * from the link alone — never its handover notes or requests.
 */

const household = (): DocumentReference => adminDb().collection('households').doc(HOUSEHOLD);
const without = (...dropped: AssistantScope[]): AssistantScope[] =>
  ASSISTANT_SCOPES.filter((scope) => !dropped.includes(scope));
const sam = principalFor(SAM);
const pat = principalFor(PAT);
const V1: AssistantScope[] = [
  'household:read',
  'calendar:read',
  'calendar:write',
  'lists:read',
  'lists:write',
];
const WINDOW = { from: '2026-10-29', to: '2026-11-11' };

beforeEach(async () => {
  await clearFirestore();
  await givenTheOakStreetNest();
  await givenTwoHomes();
});

describe('list_events without include', () => {
  it('is exactly the v1 answer: events only, no source or editable, no synced events', async () => {
    await createEvent.run(
      adminDb(),
      pat,
      { title: 'Bins', date: '2026-10-30', member_ids: [], confirm_duplicate: false },
      NOW,
    );
    const answer = await listEvents.run(adminDb(), principalFor(SAM, V1), WINDOW, NOW);
    expect(answer.occurrences).toHaveLength(1);
    expect(Object.keys(answer.occurrences[0] ?? {}).sort()).toEqual([
      'all_day',
      'created_by',
      'created_via',
      'date',
      'end_time',
      'event_id',
      'member_ids',
      'note',
      'recurring',
      'start_time',
      'title',
    ]);
    expect(JSON.stringify(answer)).not.toContain(SYNCED_TITLE);
  });

  it('reads every event, not the first 500 by id', async () => {
    const events = household().collection('events');
    for (let start = 0; start < 520; start += 260) {
      const batch = adminDb().batch();
      for (let index = start; index < start + 260; index++) {
        batch.set(events.doc(`e${String(index).padStart(4, '0')}`), {
          title: `Old ${String(index)}`,
          note: null,
          date: '2025-01-01',
          startMinute: null,
          endMinute: null,
          recurrence: null,
          memberIds: [],
          createdBy: PAT.member,
          createdAt: Timestamp.now(),
        });
      }
      await batch.commit();
    }
    await events.doc('zzz-late').set({
      title: 'Parents evening',
      note: null,
      date: '2026-11-03',
      startMinute: 1080,
      endMinute: 1140,
      recurrence: null,
      memberIds: [],
      createdBy: PAT.member,
      createdAt: Timestamp.now(),
    });
    const answer = await listEvents.run(adminDb(), sam, WINDOW, NOW);
    expect(answer.occurrences.map((occurrence) => occurrence.event_id)).toEqual(['zzz-late']);
    expect(answer.truncated).toBe(false);
  });
});

describe('list_events with include', () => {
  it('marks each event with its source and whether this connection may change it', async () => {
    await createEvent.run(
      adminDb(),
      pat,
      { title: 'Pats run', date: '2026-10-30', member_ids: [], confirm_duplicate: false },
      NOW,
    );
    const asPat = await listEvents.run(adminDb(), pat, { ...WINDOW, include: ['events'] }, NOW);
    const asSam = await listEvents.run(adminDb(), sam, { ...WINDOW, include: ['events'] }, NOW);
    const asReader = await listEvents.run(
      adminDb(),
      principalFor(SAM, without('calendar:write')),
      { ...WINDOW, include: ['events'] },
      NOW,
    );
    expect(asPat.occurrences[0]).toMatchObject({ source: 'event', editable: true });
    expect(asSam.occurrences[0]).toMatchObject({ source: 'event', editable: true });
    expect(asReader.occurrences[0]).toMatchObject({ source: 'event', editable: false });
    await createEvent.run(
      adminDb(),
      sam,
      { title: 'Sams run', date: '2026-10-31', member_ids: [], confirm_duplicate: false },
      NOW,
    );
    const again = await listEvents.run(adminDb(), pat, { ...WINDOW, include: ['events'] }, NOW);
    expect(again.occurrences.find((row) => row.title === 'Sams run')).toMatchObject({
      editable: false,
    });
  });

  it("adds birthdays and the two-homes days with handovers, in the app's words, never synced events", async () => {
    const answer = await listEvents.run(
      adminDb(),
      sam,
      { ...WINDOW, include: ['events', 'birthdays', 'custody'] },
      NOW,
    );
    const custody = answer.occurrences.filter((row) => row.source === 'custody' && row.all_day);
    expect(custody).toHaveLength(14);
    expect(custody.map((row) => (row.title.endsWith("Mum's home") ? 'a' : 'b')).join('')).toBe(
      'baaaaaaabbbbbb',
    );
    expect(answer.occurrences.filter((row) => row.date === '2026-10-30')).toEqual([
      {
        event_id: `custody:${LINK}`,
        date: '2026-10-30',
        title: "Emma · with Mum's home",
        note: null,
        all_day: true,
        start_time: null,
        end_time: null,
        member_ids: [EMMA],
        recurring: true,
        created_by: EMMA,
        created_via: null,
        source: 'custody',
        editable: false,
      },
      expect.objectContaining({
        event_id: `custody:${LINK}:handover`,
        title: "Emma goes to Mum's home",
        all_day: false,
        start_time: '17:00',
        source: 'custody',
      }),
    ]);
    expect(
      answer.occurrences.filter((row) => !row.all_day).map((row) => [row.date, row.title]),
    ).toEqual([
      ['2026-10-30', "Emma goes to Mum's home"],
      ['2026-11-06', "Emma goes to Dad's home"],
    ]);
    expect(answer.occurrences.filter((row) => row.source === 'birthday')).toEqual([
      {
        event_id: `birthday:${EMMA}`,
        date: '2026-11-02',
        title: 'Emma turns 7',
        note: null,
        all_day: true,
        start_time: null,
        end_time: null,
        member_ids: [EMMA],
        recurring: true,
        created_by: EMMA,
        created_via: null,
        source: 'birthday',
        editable: false,
      },
    ]);
    const text = JSON.stringify(answer);
    for (const leak of [SYNCED_TITLE, MEDICINE, REQUEST_NOTE, 'Mia', 'Gone']) {
      expect(text).not.toContain(leak);
    }
  });

  it('filters birthdays and custody by member like events', async () => {
    const answer = await listEvents.run(
      adminDb(),
      sam,
      { ...WINDOW, member_ids: [SAM.member], include: ['birthdays', 'custody'] },
      NOW,
    );
    expect(answer.occurrences).toEqual([]);
  });

  it('refuses birthdays or custody to a connection not allowed family details, as a v1 one is not', async () => {
    for (const include of [['birthdays'], ['custody'], ['events', 'birthdays']] as const) {
      await expect(
        listEvents.run(adminDb(), principalFor(SAM, V1), { ...WINDOW, include: [...include] }, NOW),
      ).rejects.toMatchObject({ kind: 'badRequest', reason: 'familyDetailsNotGranted' });
    }
    await expect(
      listEvents.run(adminDb(), principalFor(SAM, V1), { ...WINDOW, include: ['events'] }, NOW),
    ).resolves.toBeDefined();
  });

  it('an accepted swap moves the days and the handovers', async () => {
    await givenTwoHomes({ '2026-11-06': 'a' });
    const answer = await listEvents.run(adminDb(), sam, { ...WINDOW, include: ['custody'] }, NOW);
    expect(
      answer.occurrences.filter((row) => !row.all_day).map((row) => [row.date, row.title]),
    ).toEqual([
      ['2026-10-30', "Emma goes to Mum's home"],
      ['2026-11-07', "Emma goes to Dad's home"],
    ]);
  });
});

describe('get_custody', () => {
  it('names the home each day and the handovers, from the link alone', async () => {
    const answer = await getCustody.run(adminDb(), sam, WINDOW, NOW);
    expect(answer.children).toHaveLength(1);
    const emma = answer.children[0];
    expect(emma).toMatchObject({
      link_id: LINK,
      child_member_id: EMMA,
      child_name: 'Emma',
      homes: { a: { name: "Mum's home", color: 'coral' }, b: { name: "Dad's home", color: 'sky' } },
      this_household_side: 'a',
      handover_time: '17:00',
    });
    expect(emma?.days).toHaveLength(14);
    expect(emma?.days[0]).toEqual({
      date: '2026-10-29',
      side: 'b',
      home_name: "Dad's home",
      with_this_household: false,
      handover: false,
    });
    expect(emma?.handovers).toEqual([
      { date: '2026-10-30', to_home: "Mum's home", to_this_household: true, time: '17:00' },
      { date: '2026-11-06', to_home: "Dad's home", to_this_household: false, time: '17:00' },
    ]);
    const text = JSON.stringify(answer);
    for (const leak of [MEDICINE, REQUEST_NOTE, 'Mia']) expect(text).not.toContain(leak);
  });

  it('refuses a window over 62 days or running backwards', async () => {
    await expect(
      getCustody.run(adminDb(), sam, { from: '2026-11-01', to: '2027-01-02' }, NOW),
    ).rejects.toMatchObject({ reason: 'badWindow' });
    await expect(
      getCustody.run(adminDb(), sam, { from: '2026-11-01', to: '2026-10-31' }, NOW),
    ).rejects.toMatchObject({ reason: 'badWindow' });
  });

  it('needs people:read: a v1 connection holding calendar:read is refused', async () => {
    await expect(
      getCustody.run(adminDb(), principalFor(SAM, V1), WINDOW, NOW),
    ).rejects.toMatchObject({
      kind: 'insufficientScope',
      scope: 'people:read',
    });
  });

  it('answers through the MCP handler', async () => {
    const call = modern('tools/call', { name: 'get_custody', arguments: WINDOW });
    const reply = await exchange(acceptingOnly('t', sam), {
      body: call.body,
      headers: { ...call.headers, ...bearer('t') },
    });
    expect(reply.status).toBe(200);
    const result = rpc(reply).result as { structuredContent: { children: unknown[] } };
    expect(result.structuredContent.children).toHaveLength(1);
    expect(reply.body).not.toContain(MEDICINE);
  });
});
