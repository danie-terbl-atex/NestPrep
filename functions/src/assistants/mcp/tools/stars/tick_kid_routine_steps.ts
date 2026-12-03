import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';

import { nextTicks } from '../../../../frames/frame_ticks';
import { routineTickRef } from '../../../../kid_routines/routine_refs';
import { requireAccess } from '../../../assistant_access';
import { AssistantRefusal } from '../../../principal';
import { consumeWriteAllowance, recordActivity } from '../../activity_log';
import type { AssistantTool } from '../../tool';
import { calendarDate, documentId } from '../../validators';
import {
  ROUTINE_STEP_LIMIT,
  fallsOn,
  inStarWindow,
  readKidRoutine,
  requireKidRoutinesOn,
} from './kid_routine_documents';
import { householdToday, requireKid } from './star_documents';

const storedTick = z.object({ doneStepIds: z.array(z.string()).catch([]) });

const input = z.strictObject({
  routine_id: documentId.describe('The routine, from list_kid_routines.'),
  member_id: documentId.describe('The child, from get_household; one the routine names.'),
  date: calendarDate
    .optional()
    .describe('The day, YYYY-MM-DD: today or up to 7 days back. Leave out for today.'),
  steps: z
    .union([z.array(documentId).min(1).max(ROUTINE_STEP_LIMIT), z.literal('all')])
    .describe('Step ids from list_kid_routines, or "all" for every step.'),
  done: z.boolean().default(true).describe('true ticks the steps, false unticks them.'),
});

const output = z.object({
  tick_id: z.string(),
  routine_id: z.string(),
  member_id: z.string(),
  date: z.string(),
  done_step_ids: z.array(z.string()),
  done: z.number().int(),
  total: z.number().int(),
  finished: z.boolean(),
  stars_for_finishing: z
    .number()
    .int()
    .describe('What finishing is worth; NestPrep gives them a moment after the last step.'),
});

/**
 * `tick_kid_routine_steps` (assistants ADR-0007, kid-routines ADR-0001):
 * ticks or unticks a child's steps for one day by writing the tick the app
 * writes, keyed `{routineId}_{kidId}_{date}`, so `awardRoutineStars` gives or
 * takes back the stars without knowing an assistant did it — the frame's
 * `tickKidRoutine` with family as the author, as the rules allow. Only a real
 * day of the routine inside the window the award honours can be ticked: the
 * trigger would ignore any other, or take back what that day earned.
 */
export const tickKidRoutineSteps: AssistantTool<typeof input, typeof output> = {
  name: 'tick_kid_routine_steps',
  title: 'Tick a child’s routine steps',
  description:
    'Ticks (or with done: false unticks) steps of a NestPrep kid routine for one child on one day, as a parent. Take routine_id and step ids from list_kid_routines (or say "all") and member_id from get_household; the child must be one the routine names. date is YYYY-MM-DD, today by default, and may be up to 7 days back on a day the routine runs. When every step is done the child gets the routine’s stars a moment later; unticking a step of a finished day takes those stars back, so confirm with the member before unticking.',
  scope: 'todos:write',
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  input,
  output,
  run: async (store, principal, args, now) => {
    const access = await requireAccess(store, principal, 'todos:write', now);
    await requireKidRoutinesOn(store);
    const today = householdToday(access.household, now);
    const date = args.date ?? today;
    const reach = inStarWindow(date, today);
    if (reach !== 'ok') {
      throw new AssistantRefusal(
        'badRequest',
        reach === 'future' ? 'inTheFuture' : 'tooLongAgo',
        reach === 'future'
          ? 'That day has not come yet. Steps can be ticked for today or the 7 days before.'
          : 'That is more than 7 days ago. Steps can be ticked for today or the 7 days before.',
      );
    }
    await consumeWriteAllowance(store, principal, now);
    const tickId = `${args.routine_id}_${args.member_id}_${date}`;
    const ref = routineTickRef(store, principal.householdId, tickId);

    return store.runTransaction(async (transaction) => {
      const { routine } = await readKidRoutine(
        transaction,
        store,
        principal.householdId,
        args.routine_id,
      );
      await requireKid(transaction, store, principal.householdId, args.member_id);
      if (!routine.kidIds.includes(args.member_id)) {
        throw new AssistantRefusal(
          'badRequest',
          'notNamed',
          'That routine is not for this child. list_kid_routines shows who each routine is for.',
        );
      }
      if (args.done && !fallsOn(routine, date)) {
        throw new AssistantRefusal(
          'badRequest',
          'notAnOccurrence',
          'That routine does not run on that day. list_kid_routines shows the weekdays it runs.',
        );
      }
      const stepIds = routine.steps.map((step) => step.id);
      const asked = args.steps === 'all' ? [null] : [...new Set(args.steps)];
      const unknown = asked.find((id) => id !== null && !stepIds.includes(id));
      if (unknown !== undefined && unknown !== null) {
        throw new AssistantRefusal(
          'badRequest',
          'unknownStep',
          `There is no step ${unknown} in that routine. Use the step ids list_kid_routines gives.`,
        );
      }
      const ticked = storedTick.safeParse((await transaction.get(ref)).data());
      const doneStepIds = asked.reduce<string[]>(
        (done, step) => nextTicks(stepIds, done, step, args.done),
        ticked.success ? ticked.data.doneStepIds.filter((id) => stepIds.includes(id)) : [],
      );
      transaction.set(
        ref,
        {
          routineId: args.routine_id,
          kidId: args.member_id,
          occurrenceDate: date,
          doneStepIds,
          updatedBy: access.memberId,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      recordActivity(
        transaction,
        store,
        { principal, memberId: access.memberId },
        'tick_kid_routine_steps',
        [{ kind: 'kidRoutineTick', id: tickId }],
        now,
      );
      return {
        tick_id: tickId,
        routine_id: args.routine_id,
        member_id: args.member_id,
        date,
        done_step_ids: doneStepIds,
        done: doneStepIds.length,
        total: stepIds.length,
        finished: stepIds.length > 0 && doneStepIds.length === stepIds.length,
        stars_for_finishing: routine.points,
      };
    });
  },
};
