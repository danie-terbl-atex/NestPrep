import { beforeEach, describe, expect, it } from 'vitest';

import type { AssistantScope } from '../../src/assistants/assistant_scopes';
import { getDay } from '../../src/assistants/mcp/tools/calendar/get_day';
import { createEvent } from '../../src/assistants/mcp/tools/create_event';
import { HOUSEHOLD, NOW, SAM, TODAY, principalFor } from './assistants_mcp_fixture';
import { givenTwoHomes } from './assistants_mcp_custody_fixture';
import { givenOakStreetHomeCare } from './assistants_mcp_home_care_fixture';
import { givenOakStreetTodos } from './assistants_mcp_todos_fixture';
import { adminDb, clearFirestore } from './emulator_harness';

/**
 * `get_day` (assistants ADR-0007) reads each section through its area's own
 * tool: a connection sees only the areas it was given, a v1 connection gets
 * the calendar alone, and a section the member cannot see is left out with
 * the reason instead of failing the day.
 */

const V1_SCOPES: AssistantScope[] = [
  'household:read',
  'calendar:read',
  'calendar:write',
  'lists:read',
  'lists:write',
];

beforeEach(async () => {
  await clearFirestore();
  await givenOakStreetHomeCare();
  await givenOakStreetTodos();
  await givenTwoHomes();
  await createEvent.run(
    adminDb(),
    principalFor(SAM),
    createEvent.input.parse({
      title: 'Swimming',
      date: TODAY,
      start_time: '15:00',
      end_time: '16:00',
    }),
    NOW,
  );
});

describe('get_day', () => {
  it('gives a v1 connection the calendar alone, and says what it left out', async () => {
    const day = await getDay.run(adminDb(), principalFor(SAM, V1_SCOPES), {}, NOW);
    expect(day.date).toBe(TODAY);
    expect(day.calendar.occurrences.map((row) => row.title)).toEqual(['Swimming']);
    expect(day.calendar.occurrences[0]).not.toHaveProperty('source');
    for (const section of ['tasks', 'meals', 'lunch', 'home_care', 'nanny'] as const) {
      expect(day[section]).toBeUndefined();
    }
    expect(day.left_out.map((entry) => entry.section)).toEqual([
      'family',
      'tasks',
      'meals',
      'lunch',
      'home_care',
      'nanny',
    ]);
  });

  it('gives a connection with every area each section, and the two-homes rows with the calendar', async () => {
    const day = await getDay.run(adminDb(), principalFor(SAM), { date: TODAY }, NOW);
    const sources = new Set(day.calendar.occurrences.map((row) => row.source));
    expect(sources.has('event')).toBe(true);
    expect(sources.has('custody')).toBe(true);
    expect(day.tasks?.occurrences.length).toBeGreaterThan(0);
    expect(day.meals).toBeDefined();
    expect(day.home_care).toBeDefined();
    expect(day.nanny).toBeDefined();
    expect(Array.isArray(day.lunch)).toBe(true);
    expect(day.left_out).toEqual([]);
  });

  it('skips a child the lunch tool cannot plan for, and still tells the day', async () => {
    await adminDb()
      .collection('households')
      .doc(HOUSEHOLD)
      .collection('members')
      .doc('m-no-profile')
      .set({ displayName: 'Kai', color: 'sky', role: 'kid' });
    const day = await getDay.run(adminDb(), principalFor(SAM), { date: TODAY }, NOW);
    expect(day.lunch?.map((week) => week.child.id)).not.toContain('m-no-profile');
    expect(day.left_out).toEqual([]);
  });

  it('refuses a day that is not a date before reading anything', () => {
    expect(getDay.input.safeParse({ date: '29/10/2026' }).success).toBe(false);
  });
});
