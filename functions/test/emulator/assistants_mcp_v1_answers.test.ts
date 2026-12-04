import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ASSISTANT_SCOPES, type AssistantScope } from '../../src/assistants/assistant_scopes';
import { toolNamed } from '../../src/assistants/mcp/tools';
import { HOUSEHOLD, NOW, SAM, givenTheOakStreetNest, principalFor } from './assistants_mcp_fixture';
import { adminDb, clearFirestore } from './emulator_harness';

/**
 * What a connection made before v2 gets back (assistants ADR-0007): each v1
 * tool, called with v1 input by a v1 grant, answers inside the output schema
 * frozen from master, with no property and no enum value that schema did not
 * have, so a host that cached it and validates against it keeps working — and
 * so does a connection granted every later area, on the same cached schema.
 */

const V1_SCOPES: AssistantScope[] = [
  'household:read',
  'calendar:read',
  'calendar:write',
  'lists:read',
  'lists:write',
];

const GRANTS: [string, AssistantScope[]][] = [
  ['a v1 connection', V1_SCOPES],
  ['a connection granted every area', [...ASSISTANT_SCOPES]],
];

const jsonSchema: z.ZodType<JsonSchema> = z.lazy(() =>
  z.looseObject({
    properties: z.record(z.string(), jsonSchema).optional(),
    additionalProperties: z.union([z.boolean(), jsonSchema]).optional(),
    items: jsonSchema.optional(),
    anyOf: z.array(jsonSchema).optional(),
    enum: z.array(z.unknown()).optional(),
  }),
);
interface JsonSchema {
  properties?: Record<string, JsonSchema> | undefined;
  additionalProperties?: boolean | JsonSchema | undefined;
  items?: JsonSchema | undefined;
  anyOf?: JsonSchema[] | undefined;
  enum?: unknown[] | undefined;
}

let frozen: Record<string, JsonSchema>;

beforeAll(() => {
  const fixture = z
    .record(z.string(), z.object({ output: jsonSchema }))
    .parse(
      JSON.parse(
        readFileSync(join(__dirname, '../fixtures/assistants/v1_tool_schemas.json'), 'utf8'),
      ),
    );
  frozen = Object.fromEntries(Object.entries(fixture).map(([name, { output }]) => [name, output]));
});

/** Every path in [value] that [schema] does not name where it forbids anything else, or holds a value outside its enum. */
function strayPaths(value: unknown, schema: JsonSchema, path: string): string[] {
  if (schema.enum !== undefined && !schema.enum.includes(value)) return [path];
  if (schema.anyOf !== undefined) {
    const each = schema.anyOf.map((branch) => strayPaths(value, branch, path));
    return each.find((strays) => strays.length === 0) ?? each[0] ?? [];
  }
  if (Array.isArray(value)) {
    const items = schema.items;
    return items === undefined
      ? []
      : value.flatMap((item, index) => strayPaths(item, items, `${path}[${String(index)}]`));
  }
  if (value === null || typeof value !== 'object') return [];
  const properties = schema.properties ?? {};
  return Object.entries(value).flatMap(([key, child]) => {
    const named = properties[key];
    if (named !== undefined) return strayPaths(child, named, `${path}.${key}`);
    return schema.additionalProperties === false ? [`${path}.${key}`] : [];
  });
}

let scopes: AssistantScope[] = V1_SCOPES;

async function answerOf(name: string, args: unknown): Promise<unknown> {
  const tool = toolNamed(name);
  if (tool === undefined) throw new Error(`no tool ${name}`);
  const answer = await tool.call(adminDb(), principalFor(SAM, scopes), args, NOW);
  const schema = frozen[name];
  if (schema === undefined) throw new Error(`${name} is not a v1 tool`);
  expect(strayPaths(answer, schema, name), name).toEqual([]);
  return answer;
}

const idOf = (answer: unknown, key: string): string =>
  z.object({ [key]: z.object({ id: z.string() }) }).parse(answer)[key]?.id ?? '';

beforeEach(async () => {
  await clearFirestore();
  await givenTheOakStreetNest();
});

describe.each(GRANTS)('%s calling the v1 tools', (_grant, granted) => {
  it('gets answers inside the schemas frozen from master, nothing added', async () => {
    scopes = granted;
    expect(Object.keys(frozen)).toHaveLength(10);
    await answerOf('get_household', {});

    const event = idOf(
      await answerOf('create_event', {
        title: 'Swimming',
        date: '2026-10-30',
        start_time: '15:00',
        end_time: '16:00',
        recurrence: { frequency: 'weekly', interval: 1, weekdays: [5] },
      }),
      'event',
    );
    await answerOf('list_events', { from: '2026-10-29', to: '2026-11-12' });
    await answerOf('update_event', {
      event_id: event,
      scope: 'series',
      title: 'Swimming lessons',
    });

    const added = z
      .object({ added: z.array(z.object({ id: z.string() })) })
      .parse(await answerOf('add_grocery_items', { items: [{ name: 'Milk' }, { name: 'Soap' }] }));
    const [milk, soap] = added.added.map((item) => item.id);
    await adminDb()
      .collection('households')
      .doc(HOUSEHOLD)
      .collection('groceryItems')
      .doc(soap ?? '')
      .update({
        sourceKey: 'soap',
        sourceNote: 'Running low',
        productMatch: { retailer: 'checkers', productId: 'x', priceCents: 3499 },
      });
    await answerOf('get_grocery_list', {});
    await answerOf('update_grocery_item', { item_id: milk, quantity: '2 l' });
    await answerOf('tick_grocery_items', { item_ids: [milk] });
    await answerOf('get_grocery_list', { include_bought: true });
    await answerOf('remove_grocery_items', { item_ids: [milk, soap] });
    await answerOf('delete_event', { event_id: event, scope: 'series' });
  });
});

describe('a v1 connection asking where a grocery item came from', () => {
  it('is told where a planned item came from only when it asks, and never of home care stock', async () => {
    scopes = V1_SCOPES;
    const added = z
      .object({ added: z.array(z.object({ id: z.string() })) })
      .parse(await answerOf('add_grocery_items', { items: [{ name: 'Soap' }] }));
    await adminDb()
      .collection('households')
      .doc(HOUSEHOLD)
      .collection('groceryItems')
      .doc(added.added[0]?.id ?? '')
      .update({ sourceKey: 'soap', sourceNote: 'Running low' });
    const tool = toolNamed('get_grocery_list');
    if (tool === undefined) throw new Error('no get_grocery_list');
    const asked = await tool.call(
      adminDb(),
      principalFor(SAM, V1_SCOPES),
      { include_sources: true },
      NOW,
    );
    expect(asked).toMatchObject({
      items: [{ name: 'Soap', source: null, source_note: null, has_product_match: false }],
    });
    const withHomeCare = await tool.call(
      adminDb(),
      principalFor(SAM, [...V1_SCOPES, 'homecare:read']),
      { include_sources: true },
      NOW,
    );
    expect(withHomeCare).toMatchObject({
      items: [{ name: 'Soap', source: 'pantry', source_note: 'Running low' }],
    });
  });
});
