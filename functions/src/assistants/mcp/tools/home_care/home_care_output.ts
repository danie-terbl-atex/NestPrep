import type { Firestore, QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { z } from 'zod';

import { parsed } from '../../../../frames/frame_documents';

import {
  HOME_CARE_ROOMS,
  ROOM_READ_LIMIT,
  WITH_HELPER,
  homeCareOf,
  storedJobEvent,
  storedRoom,
  type StoredJob,
} from './home_care_documents';
import { wallClock } from './home_care_checks';

/**
 * Home care as a tool answers with it (assistants ADR-0007): snake_case keys,
 * ids as handles beside the first name or room name they stand for, days as
 * `YYYY-MM-DD` and times as the household's wall clock. Names, titles and
 * steps are text people typed, so they stay data.
 */

export const toolStep = z.object({ id: z.string(), text: z.string(), done: z.boolean() });

export const toolJobEvent = z.object({
  revision: z.number().int(),
  status: z.string(),
  by: z.string(),
  by_name: z.string().nullable(),
  note: z.string().nullable(),
  date: z.string().nullable(),
  time: z.string().nullable(),
});

export const toolJob = z.object({
  id: z.string(),
  title: z.string(),
  room_id: z.string(),
  room: z.string().nullable(),
  helper_id: z.string(),
  helper: z.string().nullable(),
  due_date: z.string(),
  overdue: z.boolean(),
  note: z.string().nullable(),
  status: z.string(),
  steps: z.array(toolStep),
  steps_done: z.number().int(),
  product_ids: z.array(z.string()),
  revision: z.number().int(),
  review_note: z.string().nullable(),
  handed_in_with_photo: z.boolean(),
  created_by: z.string(),
  history: z.array(toolJobEvent).optional(),
});
export type ToolJob = z.infer<typeof toolJob>;

export interface Lookups {
  readonly names: Readonly<Record<string, string>>;
  readonly rooms: Readonly<Record<string, string>>;
  readonly today: string;
}

export function toToolJob(id: string, job: StoredJob, lookups: Lookups): ToolJob {
  const steps = job.steps.map((step) => ({
    id: step.id,
    text: step.text,
    done: job.doneStepIds.includes(step.id),
  }));
  return {
    id,
    title: job.title,
    room_id: job.roomId,
    room: lookups.rooms[job.roomId] ?? null,
    helper_id: job.helperId,
    helper: lookups.names[job.helperId] ?? null,
    due_date: job.dueDate,
    overdue: WITH_HELPER.includes(job.status) && job.dueDate < lookups.today,
    note: job.note,
    status: job.status,
    steps,
    steps_done: steps.filter((step) => step.done).length,
    product_ids: job.productIds,
    revision: job.revision,
    review_note: job.reviewNote,
    handed_in_with_photo: job.afterPhoto !== null && job.afterPhoto !== undefined,
    created_by: job.createdBy,
  };
}

export function toToolJobEvents(
  events: readonly QueryDocumentSnapshot[],
  names: Readonly<Record<string, string>>,
  zone: string,
): z.infer<typeof toolJobEvent>[] {
  return events
    .flatMap((doc) => {
      const event = parsed(storedJobEvent, doc.data());
      const revision = Number(doc.id);
      if (event === null || !Number.isInteger(revision)) return [];
      const at = event.at === null ? null : wallClock(event.at.toDate(), zone);
      return [
        {
          revision,
          status: event.status,
          by: event.by,
          by_name: names[event.by] ?? null,
          note: event.note,
          date: at?.date ?? null,
          time: at?.time ?? null,
        },
      ];
    })
    .sort((a, b) => a.revision - b.revision);
}

/** Every room's name, by room id. */
export async function roomNames(
  store: Firestore,
  householdId: string,
): Promise<Readonly<Record<string, string>>> {
  const rooms = await homeCareOf(store, householdId, HOME_CARE_ROOMS).limit(ROOM_READ_LIMIT).get();
  return Object.fromEntries(
    rooms.docs.flatMap((doc) => {
      const room = parsed(storedRoom, doc.data());
      return room === null ? [] : [[doc.id, room.name] as const];
    }),
  );
}
