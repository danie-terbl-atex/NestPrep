import type { DocumentSnapshot, Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';

import { parsed } from '../../../../frames/frame_documents';
import { requireAccess } from '../../../assistant_access';
import type { AssistantTool } from '../../tool';
import { firstNames, householdClock, wallClock } from '../home_care/home_care_checks';
import {
  CHECKLISTS,
  MOMENTS,
  OPEN_SHIFT_LIMIT,
  SHIFTS,
  SUMMARIES,
  hubOf,
  storedChecklist,
  storedShift,
  storedSummary,
  tickKey,
  type Moment,
} from './nanny_documents';

export interface MomentProgress {
  readonly moment: Moment;
  readonly ticked: number;
  readonly total: number;
}

/**
 * How much of each moment's checklist a shift has ticked, counting only items
 * the checklist still has — `checklistProgress`, per moment.
 */
export function progressByMoment(
  checklists: Readonly<Partial<Record<Moment, readonly { id: string }[]>>>,
  ticks: Readonly<Record<string, unknown>>,
): MomentProgress[] {
  return MOMENTS.map((moment) => {
    const items = checklists[moment] ?? [];
    return {
      moment,
      ticked: items.filter((item) => ticks[tickKey(moment, item.id)] === true).length,
      total: items.length,
    };
  });
}

/** Each moment's checklist items, by moment. */
export async function readChecklists(
  store: Firestore,
  householdId: string,
): Promise<Partial<Record<Moment, { id: string; text: string }[]>>> {
  const docs = await hubOf(store, householdId, CHECKLISTS).limit(MOMENTS.length).get();
  return Object.fromEntries(
    docs.docs.flatMap((doc) => {
      const moment = MOMENTS.find((known) => known === doc.id);
      const checklist = parsed(storedChecklist, doc.data());
      return moment === undefined || checklist === null ? [] : [[moment, checklist.items] as const];
    }),
  );
}

const input = z.strictObject({});

const output = z.object({
  shift: z
    .object({
      id: z.string(),
      carer_id: z.string(),
      carer: z.string().nullable(),
      open: z.boolean(),
      started_date: z.string().nullable(),
      started_time: z.string().nullable(),
      ended_date: z.string().nullable(),
      ended_time: z.string().nullable(),
      checklist: z.array(
        z.object({
          moment: z.enum(MOMENTS),
          ticked: z.number().int(),
          total: z.number().int(),
        }),
      ),
      summary: z
        .object({
          entry_count: z.number().int(),
          counts: z.record(z.string(), z.number().int()),
          checklist_ticked: z.number().int().nullable(),
          checklist_total: z.number().int().nullable(),
        })
        .nullable()
        .describe('For an ended shift: how many things the carer logged, by kind. No notes.'),
    })
    .nullable()
    .describe('The open shift, or the last one when none is open; null when there has been none.'),
});

async function currentShift(
  store: Firestore,
  householdId: string,
): Promise<DocumentSnapshot | null> {
  const shifts = hubOf(store, householdId, SHIFTS);
  const open = await shifts.where('status', '==', 'open').limit(OPEN_SHIFT_LIMIT).get();
  const latestOpen = open.docs
    .map((doc) => ({ doc, shift: parsed(storedShift, doc.data()) }))
    .filter((entry) => entry.shift !== null)
    .sort(
      (a, b) => (b.shift?.startedAt?.toMillis() ?? 0) - (a.shift?.startedAt?.toMillis() ?? 0),
    )[0];
  if (latestOpen !== undefined) return latestOpen.doc;
  const last = await shifts.orderBy('startedAt', 'desc').limit(1).get();
  return last.docs[0] ?? null;
}

/**
 * `get_nanny_shift` (assistants ADR-0007; nanny-hub ADR-0001, ADR-0002): the
 * carer's open shift, or the last one — who, since when, and how far through
 * each moment's checklist — and for an ended shift the summary's counts. The
 * shift's entries (incidents, medicine, notes) are never read, nor the
 * summary's moments.
 */
export const getNannyShift: AssistantTool<typeof input, typeof output> = {
  name: 'get_nanny_shift',
  title: 'Get the nanny shift',
  description:
    "Returns the NestPrep nanny hub's current shift — or the last one if no carer is on shift: which carer, when it started (and ended) as the household's wall clock, and how many items of each moment's checklist (arrival, afterSchool, dinner, bedtime, beforeLeaving) are ticked. For an ended shift it also gives how many things were logged, by kind. It never includes what was logged: notes, incidents and medicine stay in the app.",
  scope: 'nanny:read',
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  input,
  output,
  run: async (store, principal, _args, now) => {
    const access = await requireAccess(store, principal, 'nanny:read', now);
    const { householdId } = principal;
    const { zone } = householdClock(access.household, now);
    const doc = await currentShift(store, householdId);
    const shift = doc === null ? null : parsed(storedShift, doc.data());
    if (doc === null || shift === null) return { shift: null };
    const open = shift.status === 'open';
    const [checklists, names, summaryDoc] = await Promise.all([
      readChecklists(store, householdId),
      firstNames(store, householdId),
      open ? null : hubOf(store, householdId, SUMMARIES).doc(doc.id).get(),
    ]);
    const summary = summaryDoc === null ? null : parsed(storedSummary, summaryDoc.data());
    const started = shift.startedAt === null ? null : wallClock(shift.startedAt.toDate(), zone);
    const ended = shift.endedAt === null ? null : wallClock(shift.endedAt.toDate(), zone);
    return {
      shift: {
        id: doc.id,
        carer_id: shift.carerMemberId,
        carer: names[shift.carerMemberId] ?? null,
        open,
        started_date: started?.date ?? null,
        started_time: started?.time ?? null,
        ended_date: ended?.date ?? null,
        ended_time: ended?.time ?? null,
        checklist: progressByMoment(checklists, shift.ticks),
        summary:
          summary === null
            ? null
            : {
                entry_count: summary.entryCount,
                counts: summary.counts,
                checklist_ticked: summary.checklist?.ticked ?? null,
                checklist_total: summary.checklist?.total ?? null,
              },
      },
    };
  },
};
