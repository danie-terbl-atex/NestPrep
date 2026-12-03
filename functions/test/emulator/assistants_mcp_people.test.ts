import { type DocumentReference } from 'firebase-admin/firestore';
import { beforeEach, describe, expect, it } from 'vitest';

import { ASSISTANT_SCOPES, type AssistantScope } from '../../src/assistants/assistant_scopes';
import { toolNamed } from '../../src/assistants/mcp/tools';
import { getHelp } from '../../src/assistants/mcp/tools/help/get_help';
import { explainAccess } from '../../src/assistants/mcp/tools/people/explain_access';
import { listPeople } from '../../src/assistants/mcp/tools/people/list_people';
import { updateMemberProfile } from '../../src/assistants/mcp/tools/people/update_member_profile';
import { ROLE_DEFAULTS } from '../../src/household/access';
import {
  EMMA,
  HOUSEHOLD,
  MIA,
  NOW,
  PAT,
  SAM,
  STRANGER,
  THANDI,
  acceptingOnly,
  bearer,
  exchange,
  givenTheOakStreetNest,
  modern,
  principalFor,
  rpc,
} from './assistants_mcp_fixture';
import {
  ELM_HIGH,
  ELSEWHERE_SCHOOL,
  GRAN,
  NEVER_SHOWN,
  NEW_HELPER,
  OAK_PRIMARY,
  OLD_HELPER,
  givenThePeople,
} from './assistants_mcp_people_fixture';
import { adminDb, clearFirestore } from './emulator_harness';

/**
 * The people and help tools against a real Firestore (assistants ADR-0007):
 * what they read is the app's own documents, with allergies only behind
 * their own scope and never severity, notes, medication or consent; what
 * `update_member_profile` writes is only the keys that move, on the documents
 * the app writes, under the rules' own who-may.
 */

const household = (): DocumentReference => adminDb().collection('households').doc(HOUSEHOLD);
const without = (...dropped: AssistantScope[]): AssistantScope[] =>
  ASSISTANT_SCOPES.filter((scope) => !dropped.includes(scope));
const sam = principalFor(SAM, without('allergies:read'));
const samWithAllergies = principalFor(SAM);
const pat = principalFor(PAT, without('allergies:read'));

async function data(ref: DocumentReference): Promise<Record<string, unknown> | undefined> {
  return (await ref.get()).data();
}

async function activity(): Promise<Record<string, unknown>[]> {
  return (await household().collection('assistantActivity').get()).docs.map((doc) => doc.data());
}

beforeEach(async () => {
  await clearFirestore();
  await givenTheOakStreetNest();
  await givenThePeople();
});

describe('get_help', () => {
  it('lists every topic by section without a topic, and gives the guide with one', async () => {
    const list = await getHelp.run(adminDb(), sam, {}, NOW);
    expect(list.sections?.map((section) => section.title)).toContain('Calendar and to-dos');
    expect(list.sections?.flatMap((section) => section.topics.map((topic) => topic.id))).toContain(
      'documents-and-the-vault',
    );
    const guide = await getHelp.run(adminDb(), sam, { topic: 'family-calendar' }, NOW);
    expect(guide.topic).toMatchObject({
      id: 'family-calendar',
      title: 'The family calendar',
      section: 'Calendar and to-dos',
    });
    expect(guide.topic?.text).toMatch(/## Steps/);
  });

  it('reaches a connection made with v1 scopes alone, through the MCP handler', async () => {
    const v1 = principalFor(SAM, ['household:read', 'calendar:read']);
    const call = modern('tools/call', { name: 'get_help', arguments: { topic: 'two-homes' } });
    const reply = await exchange(acceptingOnly('t', v1), {
      body: call.body,
      headers: { ...call.headers, ...bearer('t') },
    });
    expect(reply.status).toBe(200);
    const result = rpc(reply).result as { structuredContent: { topic: { id: string } } };
    expect(result.structuredContent.topic.id).toBe('two-homes');
  });

  it('refuses a household that switched assistants off, like every tool', async () => {
    await household().collection('assistantSettings').doc('current').set({ allowed: false });
    await expect(getHelp.run(adminDb(), sam, {}, NOW)).rejects.toMatchObject({
      reason: 'householdSwitchedOff',
    });
  });
});

describe('list_people', () => {
  it('names every member with role, colour, birthday and profile, and no allergies without the scope', async () => {
    const answer = await listPeople.run(adminDb(), sam, {}, NOW);
    expect(answer.allergies_included).toBe(false);
    expect(answer.people.map((person) => person.first_name)).toEqual([
      'Bongi',
      'Emma',
      'Gogo',
      'Joy',
      'Mia',
      'Nomsa',
      'Pat',
      'Sam',
      'Thandi',
    ]);
    expect(answer.people.find((person) => person.id === EMMA)).toEqual({
      id: EMMA,
      first_name: 'Emma',
      display_name: 'Emma Parker',
      role: 'kid',
      color: 'violet',
      is_child: true,
      claimed: false,
      birthday: '2019-11-02',
      next_birthday: '2026-11-02',
      turning: 7,
      school_id: OAK_PRIMARY,
      school_name: 'Oak Primary',
      grade: 'Grade 2',
      clothing_size: '7-8',
      shoe_size: '12',
      likes: ['Pasta', 'Lego'],
      dislikes: ['Mushrooms'],
    });
    expect(answer.schools).toEqual([
      { id: ELM_HIGH, name: 'Elm High', nut_free: false },
      { id: OAK_PRIMARY, name: 'Oak Primary', nut_free: true },
    ]);
    expect(JSON.stringify(answer)).not.toMatch(/peanut|nutFree|vegetarian/);
  });

  it('29 February without a year is kept on the 28th, a legacy member is a parent, and a bad birthday is none', async () => {
    const answer = await listPeople.run(adminDb(), sam, {}, NOW);
    expect(answer.people.find((person) => person.id === PAT.member)).toMatchObject({
      role: 'parent',
      claimed: true,
      birthday: '--02-29',
      next_birthday: '2027-02-28',
      turning: null,
    });
    expect(answer.people.find((person) => person.id === GRAN)).toMatchObject({
      role: 'parent',
      birthday: null,
      next_birthday: null,
    });
    expect(answer.people.find((person) => person.id === MIA)).toMatchObject({ is_child: true });
  });

  it('with allergies:read adds allergen codes and diet tags, and never severity, notes, medicine or consent', async () => {
    const answer = await listPeople.run(adminDb(), samWithAllergies, {}, NOW);
    expect(answer.allergies_included).toBe(true);
    expect(answer.people.find((person) => person.id === EMMA)).toMatchObject({
      allergies: ['peanut'],
      diet: ['nutFree', 'vegetarian'],
    });
    expect(answer.people.find((person) => person.id === MIA)).toMatchObject({
      allergies: [],
      diet: [],
    });
    const text = JSON.stringify(answer);
    for (const leak of NEVER_SHOWN) expect(text).not.toContain(leak);
  });

  it('refuses without people:read, and refuses a helper', async () => {
    await expect(
      listPeople.run(adminDb(), principalFor(SAM, without('people:read')), {}, NOW),
    ).rejects.toMatchObject({ kind: 'insufficientScope', scope: 'people:read' });
    await expect(listPeople.run(adminDb(), principalFor(THANDI), {}, NOW)).rejects.toMatchObject({
      reason: 'familyOnly',
    });
  });

  it('answers through the MCP handler, allergies left out for a connection without them', async () => {
    const call = modern('tools/call', { name: 'list_people', arguments: {} });
    const reply = await exchange(acceptingOnly('t', sam), {
      body: call.body,
      headers: { ...call.headers, ...bearer('t') },
    });
    expect(reply.status).toBe(200);
    const result = rpc(reply).result as { structuredContent: { people: unknown[] } };
    expect(result.structuredContent.people).toHaveLength(9);
    for (const leak of [...NEVER_SHOWN, 'peanut']) expect(reply.body).not.toContain(leak);
  });
});

describe('explain_access', () => {
  it("says each member's level per area the way the app works it out", async () => {
    const answer = await explainAccess.run(adminDb(), sam, {}, NOW);
    type Entry = (typeof answer.members)[number];
    const of = (id: string): Entry | undefined =>
      answer.members.find((member) => member.member_id === id);
    const levels = (id: string): Record<string, string> =>
      Object.fromEntries((of(id)?.areas ?? []).map((area) => [area.area, area.level]));

    expect(of(SAM.member)).toMatchObject({ role: 'admin', family: true, claimed: true });
    expect(new Set(Object.values(levels(SAM.member)))).toEqual(new Set(['edit']));
    expect(of(GRAN)).toMatchObject({ role: 'parent', family: true, claimed: false });

    expect(of(THANDI.member)).toMatchObject({ role: 'helper', role_name: 'Helper', family: false });
    expect(levels(THANDI.member)).toMatchObject({
      calendar: 'edit',
      groceries: 'edit',
      medical: 'none',
    });

    expect(of('m-nomsa')).toMatchObject({
      role: 'carer',
      role_name: 'Nanny or carer',
      shift_only: true,
    });
    expect(of('m-nomsa')?.summary).toMatch(/booked shift/);

    expect(levels(EMMA)).toEqual(ROLE_DEFAULTS.kid);
    expect(of(EMMA)).toMatchObject({ claimed: false, role_name: 'Child' });
    expect(levels(NEW_HELPER)).toEqual(ROLE_DEFAULTS.helper);

    expect(of(OLD_HELPER.member)).toMatchObject({ access_chosen: false });
    expect(new Set(Object.values(levels(OLD_HELPER.member)))).toEqual(new Set(['edit']));

    expect(of(THANDI.member)?.areas.find((area) => area.area === 'calendar')).toEqual({
      area: 'calendar',
      name: 'Calendar',
      about: 'The family week: events and appointments.',
      level: 'edit',
      level_name: 'Can change',
    });
  });

  it('answers for one member, and refuses one from another household', async () => {
    const one = await explainAccess.run(adminDb(), sam, { member_id: EMMA }, NOW);
    expect(one.members.map((member) => member.member_id)).toEqual([EMMA]);
    await expect(
      explainAccess.run(adminDb(), sam, { member_id: STRANGER }, NOW),
    ).rejects.toMatchObject({ kind: 'notFound', reason: 'memberNotFound' });
  });

  it('refuses without people:read', async () => {
    await expect(
      explainAccess.run(adminDb(), principalFor(SAM, without('people:read')), {}, NOW),
    ).rejects.toMatchObject({ kind: 'insufficientScope', scope: 'people:read' });
  });
});

describe('update_member_profile', () => {
  const profile = (id: string): DocumentReference =>
    household().collection('familyProfiles').doc(id);
  const member = (id: string): DocumentReference => household().collection('members').doc(id);

  it("an admin changes a child's school, grade, sizes and lists in only those keys, allergies untouched", async () => {
    const answer = await updateMemberProfile.run(
      adminDb(),
      sam,
      {
        member_id: EMMA,
        school_id: ELM_HIGH,
        grade: ' Grade 3 ',
        clothing_size: '',
        likes: ['Pasta', ' pasta', 'Dinosaurs', ''],
      },
      NOW,
    );
    expect(await data(profile(EMMA))).toEqual({
      isChild: true,
      likes: ['Pasta', 'Dinosaurs'],
      dislikes: ['Mushrooms'],
      diet: ['nutFree', 'vegetarian'],
      allergies: { peanut: { severity: 'severe', note: 'EpiPen in her bag' } },
      otherAllergies: { o1: { name: 'kiwi', severity: 'mild', note: null } },
      schoolId: ELM_HIGH,
      grade: 'Grade 3',
      clothingSize: null,
      shoeSize: '12',
    });
    expect(answer.person).toMatchObject({
      school_id: ELM_HIGH,
      school_name: 'Elm High',
      grade: 'Grade 3',
      clothing_size: null,
      likes: ['Pasta', 'Dinosaurs'],
    });
    expect(answer.person.allergies).toBeUndefined();
    expect(await activity()).toEqual([
      expect.objectContaining({
        tool: 'update_member_profile',
        memberId: SAM.member,
        target: { kind: 'member', id: EMMA },
      }),
    ]);
  });

  it('an admin sets a birthday on the member, keeping everything else there', async () => {
    const before = await data(member(EMMA));
    await updateMemberProfile.run(adminDb(), sam, { member_id: EMMA, birthday: '2019-11-03' }, NOW);
    expect(await data(member(EMMA))).toEqual({ ...before, birthday: '2019-11-03' });
    await updateMemberProfile.run(adminDb(), sam, { member_id: GRAN, birthday: '--02-29' }, NOW);
    expect((await data(member(GRAN)))?.['birthday']).toBe('--02-29');
    await updateMemberProfile.run(adminDb(), sam, { member_id: GRAN, birthday: null }, NOW);
    expect((await data(member(GRAN)))?.['birthday']).toBeNull();
    expect(await profile(GRAN).get()).toHaveProperty('exists', false);
  });

  it('a parent changes their own profile, which the first edit creates with just those keys', async () => {
    await updateMemberProfile.run(adminDb(), pat, { member_id: PAT.member, shoe_size: '9' }, NOW);
    expect(await data(profile(PAT.member))).toEqual({ shoeSize: '9' });
  });

  it("a parent may not change somebody else's profile, nor anybody's birthday", async () => {
    await expect(
      updateMemberProfile.run(adminDb(), pat, { member_id: EMMA, grade: 'Grade 3' }, NOW),
    ).rejects.toMatchObject({ kind: 'forbidden', reason: 'notYourProfile' });
    await expect(
      updateMemberProfile.run(
        adminDb(),
        pat,
        { member_id: PAT.member, birthday: '1990-01-01' },
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'forbidden', reason: 'adminOnly' });
    expect(await activity()).toEqual([]);
  });

  it("a school must be this household's; one already set that was deleted does not lock the rest", async () => {
    for (const school_id of [ELSEWHERE_SCHOOL, 'school-nope']) {
      await expect(
        updateMemberProfile.run(adminDb(), sam, { member_id: EMMA, school_id }, NOW),
      ).rejects.toMatchObject({ kind: 'notFound', reason: 'schoolNotFound' });
    }
    await household().collection('schools').doc(OAK_PRIMARY).delete();
    await updateMemberProfile.run(adminDb(), sam, { member_id: EMMA, grade: 'Grade 4' }, NOW);
    expect((await data(profile(EMMA)))?.['schoolId']).toBe(OAK_PRIMARY);
    await updateMemberProfile.run(adminDb(), sam, { member_id: EMMA, school_id: null }, NOW);
    expect((await data(profile(EMMA)))?.['schoolId']).toBeNull();
  });

  it('refuses a member of another household, and writes nothing', async () => {
    await expect(
      updateMemberProfile.run(adminDb(), sam, { member_id: STRANGER, grade: 'Grade 1' }, NOW),
    ).rejects.toMatchObject({ kind: 'notFound', reason: 'memberNotFound' });
    expect(
      await adminDb().collection('households').doc('h-elm').collection('familyProfiles').get(),
    ).toHaveProperty('size', 0);
  });

  it('refuses a birthday that is not a real day or is in the future, and a call that changes nothing', async () => {
    for (const birthday of ['2026-02-29', '--02-30', '2027-01-01', '14 March', '2019-3-14']) {
      await expect(
        updateMemberProfile.run(adminDb(), sam, { member_id: EMMA, birthday }, NOW),
      ).rejects.toMatchObject({ reason: 'badBirthday' });
    }
    await expect(
      updateMemberProfile.run(adminDb(), sam, { member_id: EMMA }, NOW),
    ).rejects.toMatchObject({ kind: 'badRequest', reason: 'nothingToChange' });
  });

  it("holds the rules' limits at the edge: 30 likes, 40 characters, a NestPrep id, no allergies", () => {
    const tool = updateMemberProfile.input;
    expect(
      tool.safeParse({
        member_id: EMMA,
        likes: Array.from({ length: 30 }, (_, i) => `l${String(i)}`),
      }).success,
    ).toBe(true);
    expect(
      tool.safeParse({
        member_id: EMMA,
        likes: Array.from({ length: 31 }, (_, i) => `l${String(i)}`),
      }).success,
    ).toBe(false);
    expect(tool.safeParse({ member_id: EMMA, grade: 'x'.repeat(41) }).success).toBe(false);
    expect(tool.safeParse({ member_id: 'a/b', grade: 'x' }).success).toBe(false);
    expect(tool.safeParse({ member_id: EMMA, allergies: ['peanut'] }).success).toBe(false);
    expect(tool.safeParse({ member_id: EMMA, diet: ['vegan'] }).success).toBe(false);
  });

  it('refuses without people:write, and with only people:read', async () => {
    await expect(
      updateMemberProfile.run(
        adminDb(),
        principalFor(SAM, without('people:write')),
        { member_id: EMMA, grade: 'Grade 3' },
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'insufficientScope', scope: 'people:write' });
  });

  it('writes through the MCP handler with its arguments parsed', async () => {
    const call = modern('tools/call', {
      name: 'update_member_profile',
      arguments: { member_id: EMMA, dislikes: ['Mushrooms', 'Olives'] },
    });
    const reply = await exchange(acceptingOnly('t', sam), {
      body: call.body,
      headers: { ...call.headers, ...bearer('t') },
    });
    expect(reply.status).toBe(200);
    expect((await data(profile(EMMA)))?.['dislikes']).toEqual(['Mushrooms', 'Olives']);
    await expect(
      toolNamed('update_member_profile')?.call(adminDb(), sam, { member_id: EMMA, nope: 1 }, NOW),
    ).rejects.toThrow();
  });
});
