import { describe, expect, it } from 'vitest';

import type { AssistantScope } from '../../../src/assistants/assistant_scopes';
import { ASSISTANT_TOOLS, toolsListedFor } from '../../../src/assistants/mcp/tools';

/**
 * A connection made before v2 consented to the v1 wording, which promised no
 * birthdays, co-parenting, home care or nanny hub (assistants ADR-0007). Its
 * scopes must reach nothing new beyond what is reviewed here, and it must keep
 * being shown every v1 tool.
 */

const V1_SCOPES: readonly AssistantScope[] = [
  'household:read',
  'calendar:read',
  'calendar:write',
  'lists:read',
  'lists:write',
];

const V1_NAMES = ASSISTANT_TOOLS.slice(0, 10).map((tool) => tool.name);

/** New tools a v1 grant reaches: public how-to text, and the day view of what it could already read. */
const REVIEWED_FOR_V1_GRANTS = ['get_help', 'get_day'];

describe('the tools a connection is shown', () => {
  it('a v1 connection is shown every v1 tool and only reviewed new ones', () => {
    const names = toolsListedFor(V1_SCOPES).map((tool) => tool.name);
    expect(names.slice(0, 10)).toEqual(V1_NAMES);
    for (const name of names.slice(10)) expect(REVIEWED_FOR_V1_GRANTS).toContain(name);
  });

  it('a connection that unticked a v1 scope still lists the v1 tools, as before', () => {
    expect(
      toolsListedFor(['household:read'])
        .slice(0, 10)
        .map((tool) => tool.name),
    ).toEqual(V1_NAMES);
  });

  it('a new tool is shown only to a connection granted its scope', () => {
    for (const tool of ASSISTANT_TOOLS.slice(10)) {
      expect(toolsListedFor(V1_SCOPES.filter((scope) => scope !== tool.scope))).not.toContain(tool);
      expect(toolsListedFor([tool.scope])).toContain(tool);
    }
  });
});
