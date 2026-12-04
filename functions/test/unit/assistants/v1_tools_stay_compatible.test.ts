import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ASSISTANT_TOOLS } from '../../../src/assistants/mcp/tools';

/**
 * C-0025 is additive only: members' saved prompts and habits name the v1 tools
 * and their fields, and a host adapts silently to a change instead of failing.
 * The schemas the first release published are frozen in the fixture; a later
 * release may add optional inputs and reword descriptions, but never drop,
 * rename, retype or tighten anything, and never add an output enum value: a
 * host validates an answer against the output schema it cached, and refuses
 * a value that schema never listed.
 */

type Schema = Record<string, unknown>;

const FROZEN = JSON.parse(
  readFileSync('test/fixtures/assistants/v1_tool_schemas.json', 'utf8'),
) as Record<string, { input: Schema; output: Schema }>;

function withoutDescriptions(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutDescriptions);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'description')
      .map(([key, inner]) => [key, withoutDescriptions(inner)]),
  );
}

function propertiesOf(schema: Schema): Record<string, Schema> {
  return (schema['properties'] ?? {}) as Record<string, Schema>;
}

function requiredOf(schema: Schema): string[] {
  return (schema['required'] ?? []) as string[];
}

/** Every path where `now` no longer answers what `then` promised a reader of the output. */
function outputBreaks(then: Schema, now: Schema, path: string): string[] {
  const breaks: string[] = [];
  for (const key of ['type', 'format', 'pattern', 'const', 'anyOf', 'oneOf']) {
    if (
      key in then &&
      JSON.stringify(withoutDescriptions(then[key])) !==
        JSON.stringify(withoutDescriptions(now[key]))
    ) {
      breaks.push(`${path}: ${key} changed`);
    }
  }
  if (Array.isArray(then['enum'])) {
    const before = new Set(then['enum'] as unknown[]);
    const values = new Set((now['enum'] ?? []) as unknown[]);
    for (const value of before) {
      if (!values.has(value)) breaks.push(`${path}: enum lost ${JSON.stringify(value)}`);
    }
    for (const value of values) {
      if (!before.has(value)) breaks.push(`${path}: enum gained ${JSON.stringify(value)}`);
    }
  }
  for (const key of requiredOf(then)) {
    if (!requiredOf(now).includes(key)) breaks.push(`${path}.${key}: no longer always present`);
  }
  const nowProperties = propertiesOf(now);
  for (const [key, inner] of Object.entries(propertiesOf(then))) {
    const current = nowProperties[key];
    if (current === undefined) breaks.push(`${path}.${key}: removed`);
    else breaks.push(...outputBreaks(inner, current, `${path}.${key}`));
  }
  if (then['items'] !== undefined) {
    breaks.push(
      ...outputBreaks(then['items'] as Schema, (now['items'] ?? {}) as Schema, `${path}[]`),
    );
  }
  return breaks;
}

describe('the v1 tools stay what members already use', () => {
  const tools = new Map(ASSISTANT_TOOLS.map((tool) => [tool.name, tool]));

  for (const [name, frozen] of Object.entries(FROZEN)) {
    describe(name, () => {
      const served = tools.get(name);
      const tool = served ?? { input: z.strictObject({}), output: z.object({}) };

      it('is still served', () => {
        expect(served).toBeDefined();
      });

      it('accepts every argument it accepted, exactly as before', () => {
        const input = z.toJSONSchema(tool.input, { io: 'input' }) as Schema;
        const current = propertiesOf(input);
        for (const [key, schema] of Object.entries(propertiesOf(frozen.input))) {
          expect(withoutDescriptions(current[key]), `${name}.${key}`).toEqual(
            withoutDescriptions(schema),
          );
        }
      });

      it('requires nothing new', () => {
        const input = z.toJSONSchema(tool.input, { io: 'input' }) as Schema;
        for (const key of requiredOf(input)) expect(requiredOf(frozen.input)).toContain(key);
      });

      it('still answers with every field, type and value it answered with', () => {
        const output = z.toJSONSchema(tool.output) as Schema;
        expect(outputBreaks(frozen.output, output, name)).toEqual([]);
      });
    });
  }
});
