import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { ASSISTANT_SCOPES } from '../../../src/assistants/assistant_scopes';
import { ASSISTANT_TOOLS } from '../../../src/assistants/mcp/tools';

/**
 * *Connected assistants* says what each change was (assistants ADR-0005) and
 * the consent page offers each scope; a tool or scope the app and the page
 * cannot name would reach a member as "Made a change" or not at all.
 */

const COPY = readFileSync('../app/lib/shared/copy/assistants_copy.dart', 'utf8');
const CONSENT = readFileSync('../hosting/src/pages/connect.html', 'utf8');

describe('what the app and the consent page can name', () => {
  for (const tool of ASSISTANT_TOOLS.filter((listed) => !listed.annotations.readOnlyHint)) {
    it(`the app words ${tool.name}`, () => {
      expect(COPY).toContain(`'${tool.name}' =>`);
    });
  }

  for (const scope of ASSISTANT_SCOPES) {
    it(`the consent page offers ${scope}`, () => {
      expect(CONSENT).toContain(`data-scope="${scope}"`);
    });
  }
});
