import type { DocumentReference } from 'firebase-admin/firestore';
import { beforeEach, describe, expect, it } from 'vitest';

import { ASSISTANT_SCOPES } from '../../src/assistants/assistant_scopes';
import { ROOM_CREATE_KEYS } from '../../src/assistants/mcp/tools/home_care/home_care_documents';
import {
  addRooms,
  deleteRoom,
  listRooms,
  updateRoom,
} from '../../src/assistants/mcp/tools/home_care/rooms';
import {
  HOUSEHOLD,
  NOW,
  OTHER_HOUSEHOLD,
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
  BATHROOM,
  ELM_ROOM,
  KITCHEN,
  givenOakStreetHomeCare,
} from './assistants_mcp_home_care_fixture';
import { adminDb, clearFirestore } from './emulator_harness';

/**
 * Setting up a home's rooms (assistants ADR-0007; home-care ADR-0001): the
 * room documents the app writes, in the caller's member's name, never more
 * than the app shows, one activity line per room, and every refusal the
 * rules would give.
 */

const household = (): DocumentReference => adminDb().collection('households').doc(HOUSEHOLD);
const room = (id: string): DocumentReference => household().collection('homeCareRooms').doc(id);
const sam = principalFor(SAM);
const readOnly = principalFor(
  SAM,
  ASSISTANT_SCOPES.filter((scope) => scope !== 'homecare:write'),
);

async function activity(): Promise<{ tool: string; kind: string; id: string }[]> {
  const lines = await household().collection('assistantActivity').get();
  return lines.docs.map((doc) => {
    const target = doc.get('target') as { kind: string; id: string };
    return { tool: doc.get('tool') as string, kind: target.kind, id: target.id };
  });
}

async function roomCount(): Promise<number> {
  return (await household().collection('homeCareRooms').count().get()).data().count;
}

beforeEach(async () => {
  await clearFirestore();
  await givenOakStreetHomeCare();
});

describe('list_rooms', () => {
  it("lists this household's rooms by name, never another's", async () => {
    const answer = await listRooms.run(adminDb(), sam, {}, NOW);
    expect(answer).toEqual({
      rooms: [
        { id: KITCHEN, name: 'Kitchen', kind: 'kitchen' },
        { id: BATHROOM, name: 'Main bathroom', kind: 'bathroom' },
      ],
      room_limit: 60,
    });
    expect(answer.rooms.map((row) => row.id)).not.toContain(ELM_ROOM);
  });

  it('a helper is refused, whatever her grant', async () => {
    await expect(listRooms.run(adminDb(), principalFor(THANDI), {}, NOW)).rejects.toMatchObject({
      kind: 'forbidden',
    });
  });
});

describe('add_rooms', () => {
  it('writes each room as the app does, in the member’s name, with one activity line each', async () => {
    const answer = await addRooms.run(
      adminDb(),
      sam,
      addRooms.input.parse({
        rooms: [
          { name: "  Lily's room ", kind: 'kidsRoom' },
          { name: 'Garage', kind: 'garage' },
        ],
      }),
      NOW,
    );
    expect(answer.already_there).toEqual([]);
    expect(answer.added.map(({ name, kind }) => ({ name, kind }))).toEqual([
      { name: "Lily's room", kind: 'kidsRoom' },
      { name: 'Garage', kind: 'garage' },
    ]);
    for (const added of answer.added) {
      const stored = (await room(added.id).get()).data() ?? {};
      expect(Object.keys(stored).sort()).toEqual([...ROOM_CREATE_KEYS].sort());
      expect(stored).toMatchObject({ name: added.name, kind: added.kind, createdBy: SAM.member });
    }
    expect((await activity()).sort((a, b) => a.id.localeCompare(b.id))).toEqual(
      answer.added
        .map((added) => ({ tool: 'add_rooms', kind: 'homeCareRoom', id: added.id }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    );
  });

  it('asked again, adds nothing twice: a name already there, in any case, answers with that room', async () => {
    const answer = await addRooms.run(
      adminDb(),
      sam,
      addRooms.input.parse({
        rooms: [
          { name: 'kitchen', kind: 'kitchen' },
          { name: 'Office', kind: 'office' },
          { name: 'OFFICE', kind: 'office' },
        ],
      }),
      NOW,
    );
    expect(answer.already_there).toEqual([{ id: KITCHEN, name: 'Kitchen', kind: 'kitchen' }]);
    expect(answer.added.map((added) => added.name)).toEqual(['Office']);
    expect(await roomCount()).toBe(3);
  });

  it('nothing new writes nothing and logs nothing', async () => {
    const answer = await addRooms.run(
      adminDb(),
      sam,
      addRooms.input.parse({ rooms: [{ name: 'Main Bathroom', kind: 'bathroom' }] }),
      NOW,
    );
    expect(answer.added).toEqual([]);
    expect(await activity()).toEqual([]);
  });

  it('never takes a household past the rooms the app shows', async () => {
    const batch = adminDb().batch();
    for (let index = 0; index < 58; index += 1) {
      batch.set(room(`room-${String(index)}`), {
        name: `Room ${String(index)}`,
        kind: 'other',
        createdBy: SAM.member,
      });
    }
    await batch.commit();
    await expect(
      addRooms.run(
        adminDb(),
        sam,
        addRooms.input.parse({ rooms: [{ name: 'Attic', kind: 'other' }] }),
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'conflict', reason: 'tooManyRooms' });
    expect(await roomCount()).toBe(60);
    expect(await activity()).toEqual([]);
  });

  it('refuses a blank or over-long name, an unknown kind, and too many at once before reading anything', () => {
    const bad = [
      { rooms: [{ name: '   ', kind: 'kitchen' }] },
      { rooms: [{ name: 'x'.repeat(61), kind: 'kitchen' }] },
      { rooms: [{ name: 'Cellar', kind: 'cellar' }] },
      { rooms: [] },
      {
        rooms: Array.from({ length: 21 }, (_, index) => ({
          name: `R${String(index)}`,
          kind: 'other',
        })),
      },
      { rooms: [{ name: 'Den', kind: 'other', household_id: OTHER_HOUSEHOLD }] },
    ];
    for (const args of bad) expect(addRooms.input.safeParse(args).success).toBe(false);
  });

  it('is refused to a parent whose home care level is none right now (off shift), and writes nothing', async () => {
    await household().update({ [`shiftOnly.${PAT.member}`]: true });
    await expect(
      addRooms.run(
        adminDb(),
        principalFor(PAT),
        addRooms.input.parse({ rooms: [{ name: 'Den', kind: 'other' }] }),
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'forbidden', reason: 'noAccess' });
    expect(await roomCount()).toBe(2);
  });
});

describe('update_room', () => {
  it('moves only the keys that change and leaves what a newer app wrote', async () => {
    await room(KITCHEN).update({ newerField: 'kept' });
    const answer = await updateRoom.run(
      adminDb(),
      sam,
      updateRoom.input.parse({ room_id: KITCHEN, name: 'Big kitchen', kind: 'kitchen' }),
      NOW,
    );
    expect(answer).toEqual({
      room: { id: KITCHEN, name: 'Big kitchen', kind: 'kitchen' },
      changed: true,
    });
    expect((await room(KITCHEN).get()).data()).toMatchObject({
      name: 'Big kitchen',
      kind: 'kitchen',
      createdBy: SAM.member,
      newerField: 'kept',
    });
    expect(await activity()).toEqual([{ tool: 'update_room', kind: 'homeCareRoom', id: KITCHEN }]);
  });

  it('a change of case alone is a change; the same name and kind writes nothing', async () => {
    const same = await updateRoom.run(
      adminDb(),
      sam,
      updateRoom.input.parse({ room_id: KITCHEN, name: 'Kitchen' }),
      NOW,
    );
    expect(same.changed).toBe(false);
    expect(await activity()).toEqual([]);
    const cased = await updateRoom.run(
      adminDb(),
      sam,
      updateRoom.input.parse({ room_id: KITCHEN, name: 'KITCHEN' }),
      NOW,
    );
    expect(cased).toMatchObject({ changed: true, room: { name: 'KITCHEN' } });
  });

  it("refuses another room's name, a missing room, another household's room and an empty change", async () => {
    await expect(
      updateRoom.run(
        adminDb(),
        sam,
        updateRoom.input.parse({ room_id: KITCHEN, name: 'main bathroom' }),
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'conflict', reason: 'roomNameTaken' });
    for (const id of ['room-missing', ELM_ROOM]) {
      await expect(
        updateRoom.run(adminDb(), sam, updateRoom.input.parse({ room_id: id, name: 'Den' }), NOW),
      ).rejects.toMatchObject({ kind: 'notFound', reason: 'unknownRoom' });
    }
    await expect(
      updateRoom.run(adminDb(), sam, updateRoom.input.parse({ room_id: KITCHEN }), NOW),
    ).rejects.toMatchObject({ kind: 'badRequest', reason: 'nothingToChange' });
    expect((await room(KITCHEN).get()).get('name')).toBe('Kitchen');
    expect(await activity()).toEqual([]);
  });
});

describe('delete_room', () => {
  it('removes the room and counts the jobs and routines still tagged with it', async () => {
    const answer = await deleteRoom.run(adminDb(), sam, { room_id: KITCHEN }, NOW);
    expect((await room(KITCHEN).get()).exists).toBe(false);
    expect(answer.deleted).toBe(KITCHEN);
    expect(answer.jobs_still_tagged).toBeGreaterThan(0);
    expect(answer.routines_still_tagged).toBeGreaterThan(0);
    const jobs = await household().collection('homeCareJobs').where('roomId', '==', KITCHEN).get();
    expect(answer.jobs_still_tagged).toBe(jobs.size);
    expect(await activity()).toEqual([{ tool: 'delete_room', kind: 'homeCareRoom', id: KITCHEN }]);
  });

  it("refuses a missing room and another household's, and deletes nothing", async () => {
    for (const id of ['room-missing', ELM_ROOM]) {
      await expect(deleteRoom.run(adminDb(), sam, { room_id: id }, NOW)).rejects.toMatchObject({
        kind: 'notFound',
        reason: 'unknownRoom',
      });
    }
    expect(
      (
        await adminDb()
          .collection('households')
          .doc(OTHER_HOUSEHOLD)
          .collection('homeCareRooms')
          .doc(ELM_ROOM)
          .get()
      ).exists,
    ).toBe(true);
    expect(await activity()).toEqual([]);
  });
});

describe('through the MCP handler', () => {
  it('adds rooms as structured content', async () => {
    const call = modern('tools/call', {
      name: 'add_rooms',
      arguments: { rooms: [{ name: 'Laundry', kind: 'laundry' }] },
    });
    const reply = await exchange(acceptingOnly('t', sam), {
      body: call.body,
      headers: { ...call.headers, ...bearer('t') },
    });
    expect(reply.status).toBe(200);
    const result = rpc(reply).result as { structuredContent: { added: { name: string }[] } };
    expect(result.structuredContent.added.map((added) => added.name)).toEqual(['Laundry']);
  });

  it('a room write without homecare:write is 403 insufficient_scope, and nothing moves', async () => {
    const call = modern('tools/call', {
      name: 'delete_room',
      arguments: { room_id: KITCHEN },
    });
    const reply = await exchange(acceptingOnly('t', readOnly), {
      body: call.body,
      headers: { ...call.headers, ...bearer('t') },
    });
    expect(reply.status).toBe(403);
    expect(reply.headers['www-authenticate']).toContain('scope="homecare:write"');
    expect((await room(KITCHEN).get()).exists).toBe(true);
  });
});
