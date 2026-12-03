import { describe, expect, it } from 'vitest';

import { ASSISTANT_SCOPES, type AssistantScope } from '../../../src/assistants/assistant_scopes';
import { instructionsFor } from '../../../src/assistants/mcp/mcp_server';

/**
 * What the model is told on connecting names only the areas the connection
 * was given (assistants ADR-0007), so a v1 grant is never pointed at to-dos
 * or meals it has no tools for.
 */

const V1: AssistantScope[] = [
  'household:read',
  'calendar:read',
  'calendar:write',
  'lists:read',
  'lists:write',
];

describe('instructionsFor', () => {
  it('tells a v1 connection about the calendar and the grocery list alone', () => {
    const told = instructionsFor(V1);
    expect(told).toContain('This connection can reach the shared calendar and the grocery list.');
    expect(told).toMatch(/get_household first/);
    expect(told).not.toMatch(/to-dos|stars|recipes|lunch|home care|nanny|birthdays/);
  });

  it('names every area a connection with all scopes was given', () => {
    const told = instructionsFor(ASSISTANT_SCOPES);
    for (const area of [
      'to-dos',
      'recipes',
      'lunch boxes',
      'home care',
      'nanny hub',
      'birthdays',
    ]) {
      expect(told).toContain(area);
    }
    expect(told).toContain("spending a child's stars");
  });
});
