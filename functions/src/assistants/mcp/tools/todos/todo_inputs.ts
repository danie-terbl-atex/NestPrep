import { z } from 'zod';

import { NOTE_LIMIT, TITLE_LIMIT, documentId, memberIds } from '../../validators';
import { ROUTINE_COLORS } from './todo_documents';

/**
 * The shapes a to-do tool's arguments must have (todos ADR-0001, ADR-0003,
 * ADR-0005; assistants ADR-0007), held to what the rules and the Dart model
 * accept: stars a whole number from 0 to 100, a picture id in the rules'
 * pattern, a colour from the member palette.
 */

export const MAX_TASK_POINTS = 100;

export const taskTitle = z.string().trim().min(1).max(TITLE_LIMIT);
export const taskNote = z.string().trim().max(NOTE_LIMIT);
export const routineName = z.string().trim().min(1).max(TITLE_LIMIT);

export const taskId = documentId.describe('The to-do, from list_tasks or create_task.');
export const routineId = documentId.describe(
  'A routine, from list_todo_routines or save_todo_routine.',
);

export const assigneeIds = memberIds.describe(
  'Member ids from get_household who this is for. Empty means anyone in the family may do it.',
);

export const taskPoints = z
  .number()
  .int()
  .min(0)
  .max(MAX_TASK_POINTS)
  .describe(
    'Stars a child earns for doing it, 0 to 100; 0 for none. Only kids earn stars, and a starred chore must name them in assignee_ids.',
  );

export const needsApproval = z
  .boolean()
  .describe(
    'Whether a grown-up checks it before a child’s stars land. Means nothing on a chore worth 0 stars.',
  );

export const taskPicture = z
  .string()
  .regex(/^[a-z0-9-]{1,48}$/, 'a picture id: lower-case letters, digits and dashes')
  .describe(
    'A sticker id from the NestPrep app’s picture library for a child who cannot read yet, e.g. "get-dressed" or "brush-teeth". Leave it out unless the member names one; an id the app does not ship shows nothing.',
  );

export const routineColor = z
  .enum(ROUTINE_COLORS)
  .describe('The colour the routine is drawn in, from the member palette.');
