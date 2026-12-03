import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { getHelp } from '../../../src/assistants/mcp/tools/help/get_help';
import { HELP_SECTIONS, HELP_TOPIC_IDS } from '../../../src/assistants/mcp/tools/help/help_topics';

/**
 * `get_help` answers from `help_topics.ts`, generated from the repo's
 * `guides/` (assistants ADR-0007), because Functions deploys only
 * `functions/`. A guide edited without a build would be answered as the old
 * one with nothing failing — so the committed module must be exactly what the
 * guides build to, and hold every guide.
 */

const functionsDir = resolve(import.meta.dirname, '../../..');
const guidesDir = resolve(functionsDir, '../guides');
const builder = resolve(functionsDir, 'tools/build-help.mjs');

describe('the help topics are generated from guides/', () => {
  it('and the committed module is what they build to', () => {
    expect(() =>
      execFileSync(process.execPath, [builder, '--check'], { stdio: 'pipe' }),
    ).not.toThrow();
  });

  it('with every section and every guide in it, once', () => {
    const sections = readdirSync(guidesDir).filter((name) => /^\d{2}-/.test(name));
    expect(HELP_SECTIONS.map((section) => section.id)).toEqual(sections.sort());
    const guides = sections.flatMap((section) =>
      readdirSync(resolve(guidesDir, section), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name),
    );
    expect([...HELP_TOPIC_IDS].sort()).toEqual(guides.sort());
    expect(new Set(HELP_TOPIC_IDS).size).toBe(HELP_TOPIC_IDS.length);
  });

  it('each with a title, a summary and steps, and no pictures, HTML, links or filming notes', () => {
    for (const topic of HELP_SECTIONS.flatMap((section) => section.topics)) {
      expect(topic.title, topic.id).not.toBe('');
      expect(topic.summary, topic.id).not.toBe('');
      expect(topic.text, topic.id).toMatch(/^# /);
      expect(topic.text.length, topic.id).toBeLessThanOrEqual(12_001);
      expect(topic.text, topic.id).not.toMatch(
        /!\[|<[a-z/][^>]*>|\]\(|Devices on screen|Not live yet|Before filming/i,
      );
    }
  });

  it('a section title drops its number', () => {
    expect(HELP_SECTIONS.find((section) => section.id === '05-calendar-and-todos')?.title).toBe(
      'Calendar and to-dos',
    );
  });

  it('a topic the tool does not know is refused by its schema', () => {
    expect(getHelp.input.safeParse({ topic: 'family-calendar' }).success).toBe(true);
    expect(getHelp.input.safeParse({ topic: 'how-to-hack' }).success).toBe(false);
  });
});
