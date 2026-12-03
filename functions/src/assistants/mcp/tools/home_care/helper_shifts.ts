import { z } from 'zod';

import { parsed } from '../../../../frames/frame_documents';

import { addDays, daysBetween, instantOf } from '../../../../calendar_sync/zoned_time';
import { requireAccess } from '../../../assistant_access';
import { AssistantRefusal } from '../../../principal';
import type { AssistantTool } from '../../tool';
import { EVENT_WINDOW_DAYS, calendarDate, documentId } from '../../validators';
import { firstNames, householdClock, requireSwitchedOnInApp, wallClock } from './home_care_checks';
import { HOME_CARE_SHIFTS, SHIFT_READ_LIMIT, homeCareOf, storedShift } from './home_care_documents';

const toolShift = z.object({
  id: z.string(),
  helper_id: z.string(),
  helper: z.string().nullable(),
  open: z.boolean(),
  started_date: z.string(),
  started_time: z.string(),
  ended_date: z.string().nullable(),
  ended_time: z.string().nullable(),
  minutes: z.number().int().nullable(),
});

const input = z.strictObject({
  helper_id: documentId.optional().describe("Only this helper's shifts (a member id)."),
  from: calendarDate
    .optional()
    .describe('First day a shift started on, YYYY-MM-DD. Defaults to 13 days before to.'),
  to: calendarDate
    .optional()
    .describe(
      `Last day, YYYY-MM-DD, inclusive; at most ${String(EVENT_WINDOW_DAYS)} days after from. Defaults to today.`,
    ),
});

const output = z.object({
  from: z.string(),
  to: z.string(),
  shifts: z.array(toolShift),
  truncated: z.boolean(),
});

/**
 * `list_helper_shifts` (assistants ADR-0007; home-care ADR-0007): when each
 * helper clocked in and out, as the household's wall clock. Read only:
 * nothing here clocks anybody in or out.
 */
export const listHelperShifts: AssistantTool<typeof input, typeof output> = {
  name: 'list_helper_shifts',
  title: 'List helper shifts',
  description:
    "Lists when the NestPrep household's helpers clocked in and out (home care), newest first, for shifts started between from and to (YYYY-MM-DD, at most 62 days; by default the last two weeks), optionally for one helper. Times are the household's wall clock (HH:MM); an open shift is still going. This is read only: shifts are clocked in and out in the app, never by an assistant. Needs helper shifts switched on in NestPrep.",
  scope: 'homecare:read',
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  input,
  output,
  run: async (store, principal, args, now) => {
    const access = await requireAccess(store, principal, 'homecare:read', now);
    await requireSwitchedOnInApp(store, 'homeCareShifts', 'Helper shifts');
    const { zone, today } = householdClock(access.household, now);
    const to = args.to ?? today;
    const from = args.from ?? addDays(to, -13);
    const span = daysBetween(from, to) + 1;
    if (span < 1 || span > EVENT_WINDOW_DAYS) {
      throw new AssistantRefusal(
        'badRequest',
        'badWindow',
        `from must be on or before to, at most ${String(EVENT_WINDOW_DAYS)} days apart.`,
      );
    }
    const shifts = homeCareOf(store, principal.householdId, HOME_CARE_SHIFTS);
    const [snapshot, names] = await Promise.all([
      (args.helper_id === undefined ? shifts : shifts.where('helperId', '==', args.helper_id))
        .where('startedAt', '>=', instantOf(from, 0, zone))
        .where('startedAt', '<', instantOf(addDays(to, 1), 0, zone))
        .orderBy('startedAt', 'desc')
        .limit(SHIFT_READ_LIMIT)
        .get(),
      firstNames(store, principal.householdId),
    ]);
    return {
      from,
      to,
      shifts: snapshot.docs.flatMap((doc) => {
        const shift = parsed(storedShift, doc.data());
        if (shift === null) return [];
        const started = shift.startedAt.toDate();
        const ended = shift.endedAt?.toDate() ?? null;
        const start = wallClock(started, zone);
        const end = ended === null ? null : wallClock(ended, zone);
        return [
          {
            id: doc.id,
            helper_id: shift.helperId,
            helper: names[shift.helperId] ?? null,
            open: shift.status === 'open',
            started_date: start.date,
            started_time: start.time,
            ended_date: end?.date ?? null,
            ended_time: end?.time ?? null,
            minutes:
              ended === null ? null : Math.round((ended.getTime() - started.getTime()) / 60_000),
          },
        ];
      }),
      truncated: snapshot.size >= SHIFT_READ_LIMIT,
    };
  },
};
