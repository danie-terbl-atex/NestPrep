import { z } from 'zod';

import { requireAccess } from '../../../assistant_access';
import type { AssistantTool } from '../../tool';
import { HELP_SECTIONS, HELP_TOPIC_IDS } from './help_topics';

const input = z.strictObject({
  topic: z
    .enum(HELP_TOPIC_IDS)
    .optional()
    .describe('A topic id from the list this tool returns without one. Leave out to get the list.'),
});

const output = z.object({
  sections: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        topics: z.array(z.object({ id: z.string(), title: z.string(), summary: z.string() })),
      }),
    )
    .optional()
    .describe('Every topic, grouped by section. Present when no topic was asked for.'),
  topic: z
    .object({
      id: z.string(),
      title: z.string(),
      section: z.string(),
      text: z.string().describe('The guide as markdown: who it is for and the steps in the app.'),
    })
    .optional(),
});

/**
 * `get_help` (assistants ADR-0007): the app's own how-to guides, bundled from
 * `guides/` at build time (`help_topics.ts`, `npm run help:build`), so the
 * assistant can explain any part of NestPrep — including the parts it has no
 * tool for. Public text about the app, nothing about the household, so a
 * `household:read` connection reaches it.
 */
export const getHelp: AssistantTool<typeof input, typeof output> = {
  name: 'get_help',
  title: 'How NestPrep works',
  description:
    "Explains how to do things in the NestPrep app, step by step, from NestPrep's own guides. Use it whenever a member asks how something works or how to do something, and especially for what you have no tool for: documents and the vault, live location and arrival alerts, linking shops and filling a shop cart, Premium and codes, the nestprep Home frame, inviting people and choosing what they see, two homes, notifications. Call it without a topic for the list of topics (id, title, one line each, grouped by section), then with the topic id for the guide. Answer in your own words with the app's button names.",
  scope: 'household:read',
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  input,
  output,
  run: async (store, principal, { topic }, now) => {
    await requireAccess(store, principal, 'household:read', now);
    if (topic === undefined) {
      return {
        sections: HELP_SECTIONS.map((section) => ({
          id: section.id,
          title: section.title,
          topics: section.topics.map(({ id, title, summary }) => ({ id, title, summary })),
        })),
      };
    }
    const section = HELP_SECTIONS.find((candidate) =>
      candidate.topics.some((known) => known.id === topic),
    );
    const guide = section?.topics.find((known) => known.id === topic);
    return section === undefined || guide === undefined
      ? { sections: [] }
      : { topic: { id: guide.id, title: guide.title, section: section.title, text: guide.text } };
  },
};
