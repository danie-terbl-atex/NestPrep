import { hash } from 'node:crypto';

import { hemisphereOf } from '../avatars/avatar_moments';
import { addDays, weekdayOf } from '../calendar_sync/zoned_time';
import { type FrameAvatar, frameAvatarOf } from '../frames/frame_avatar';
import {
  type FrameDaySources,
  clockTime,
  firstName,
  frameNote,
  mealSlotsOn,
} from '../frames/frame_day';
import { type FrameKidRoutine, kidRoutinesPanel } from '../frames/frame_kid_routines';
import { FRAME_OVERDUE_DAYS } from '../frames/frame_policy';
import type { FrameReward } from '../frames/frame_rewards';
import { memberColorHex } from '../frames/member_colors';
import { choreOccurrencesOn, eventOccurrencesOn } from '../notifications/day_occurrences';
import { completionKey, skippedOn } from '../notifications/digest_reads';
import type { PerchSleep } from './perch_documents';
import { refreshAfterSeconds } from './perch_policy';

export const KID_DAY_AHEAD = 1;

export type KidDaySources = Pick<
  FrameDaySources,
  | 'names'
  | 'colors'
  | 'looks'
  | 'birthdays'
  | 'events'
  | 'chores'
  | 'meals'
  | 'kidRoutines'
  | 'rewards'
> & {
  readonly memberId: string;
  readonly perchName: string;
  readonly sleep: PerchSleep;
  readonly today: string;
  readonly localMinute: number;
  readonly timeZone: string | null;
  readonly waitingRewardIds: readonly string[];
};

export type KidRoutine = Omit<FrameKidRoutine, 'who'>;

export interface KidChore {
  readonly id: string;
  readonly date: string;
  readonly title: string;
  readonly done: boolean;
  readonly note?: string;
  readonly stars?: number;
  readonly needsCheck?: true;
  readonly picture?: string;
}

export interface KidEvent {
  readonly date: string;
  readonly title: string;
  readonly allDay: boolean;
  readonly start: string | null;
  readonly end: string | null;
  readonly note: string | null;
}

export interface KidDayBody {
  readonly perch: { readonly name: string };
  readonly child: {
    readonly name: string;
    readonly color: string | null;
    readonly avatar?: FrameAvatar;
  };
  readonly today: string;
  readonly sleep: { readonly windDown: string; readonly lightsOut: string; readonly wake: string };
  readonly routines: KidRoutine[];
  readonly chores: KidChore[];
  readonly stars?: {
    readonly balance: number;
    readonly rewards: FrameReward[];
    readonly waiting: string[];
  };
  readonly events: KidEvent[];
  readonly meals: { readonly slots: { readonly slot: string; readonly title: string }[] };
}

export type KidDay = KidDayBody & {
  readonly status: 'linked';
  readonly etag: string;
  readonly refreshAfterSeconds: number;
};

export function assembleKidDay(sources: KidDaySources): KidDay {
  const body = kidDayBody(sources);
  return {
    status: 'linked',
    etag: etagOf(body),
    refreshAfterSeconds: refreshAfterSeconds(sources.localMinute, sources.sleep),
    ...body,
  };
}

export function etagOf(body: KidDayBody): string {
  return hash('sha256', JSON.stringify(body), 'hex').slice(0, 32);
}

function kidDayBody(sources: KidDaySources): KidDayBody {
  const { memberId } = sources;
  const name = firstName(sources.names[memberId] ?? '');
  const avatar = frameAvatarOf(sources.looks?.[memberId], {
    today: sources.today,
    hemisphere: hemisphereOf(sources.timeZone),
    birthday: sources.birthdays?.[memberId] ?? null,
  });
  return {
    perch: { name: sources.perchName },
    child: {
      name,
      color: memberColorHex(sources.colors[memberId]),
      ...(avatar === undefined ? {} : { avatar }),
    },
    today: sources.today,
    sleep: {
      windDown: clockTime(sources.sleep.windDown) ?? '00:00',
      lightsOut: clockTime(sources.sleep.lightsOut) ?? '00:00',
      wake: clockTime(sources.sleep.wake) ?? '00:00',
    },
    routines: routinesOf(sources, name),
    chores: choresOf(sources),
    ...starsOf(sources),
    events: eventsOf(sources),
    meals: {
      slots:
        sources.meals === undefined
          ? []
          : mealSlotsOn(sources.meals, weekdayOf(sources.today)).map(({ slot, title }) => ({
              slot,
              title,
            })),
    },
  };
}

function routinesOf(sources: KidDaySources, name: string): KidRoutine[] {
  if (sources.kidRoutines === undefined || name === '') return [];
  return kidRoutinesPanel(
    sources.kidRoutines,
    sources.today,
    { [sources.memberId]: name },
    clockTime,
  ).map(({ id, name: routineName, slot, date, done, stars, finishBy, steps }) => ({
    id,
    name: routineName,
    slot,
    date,
    done,
    ...(stars === undefined ? {} : { stars }),
    ...(finishBy === undefined ? {} : { finishBy }),
    steps,
  }));
}

function choresOf(sources: KidDaySources): KidChore[] {
  const records = sources.chores;
  if (records === undefined) return [];
  const rank = (chore: KidChore): number => (chore.done ? 2 : chore.date < sources.today ? 0 : 1);
  return Array.from({ length: FRAME_OVERDUE_DAYS + 1 }, (_, back) =>
    addDays(sources.today, back - FRAME_OVERDUE_DAYS),
  )
    .flatMap((date) =>
      choreOccurrencesOn(date, records.tasks, records.routines)
        .filter((chore) => chore.assigneeIds.includes(sources.memberId))
        .map((chore): KidChore => {
          const done = records.completed.has(completionKey(chore.taskId, date));
          const note = frameNote(chore.note);
          const stars = chore.points > 0;
          return {
            id: chore.taskId,
            date,
            title: chore.title,
            done,
            ...(note === null ? {} : { note }),
            ...(stars ? { stars: chore.points } : {}),
            ...(stars && chore.needsApproval ? { needsCheck: true as const } : {}),
            ...(chore.picture === null ? {} : { picture: chore.picture }),
          };
        })
        .filter((chore) => date === sources.today || !chore.done),
    )
    .map((chore, index) => ({ chore, index }))
    .sort(
      (a, b) =>
        rank(a.chore) - rank(b.chore) ||
        a.chore.date.localeCompare(b.chore.date) ||
        a.chore.title.localeCompare(b.chore.title) ||
        a.index - b.index,
    )
    .map(({ chore }) => chore);
}

function starsOf(sources: KidDaySources): Pick<KidDayBody, 'stars'> {
  const rewards = sources.rewards;
  if (rewards === undefined) return {};
  return {
    stars: {
      balance: rewards.stars[sources.memberId] ?? 0,
      rewards: [...rewards.items].sort((a, b) => a.cost - b.cost || a.title.localeCompare(b.title)),
      waiting: [...sources.waitingRewardIds],
    },
  };
}

function eventsOf(sources: KidDaySources): KidEvent[] {
  const window = sources.events;
  if (window === undefined) return [];
  return Array.from({ length: KID_DAY_AHEAD + 1 }, (_, offset) =>
    addDays(sources.today, offset),
  ).flatMap((date) =>
    eventOccurrencesOn(date, window.own, skippedOn(window, date), window.synced)
      .filter((event) => event.memberIds.length === 0 || event.memberIds.includes(sources.memberId))
      .map((event) => ({
        date,
        title: event.title,
        allDay: event.startMinute === null,
        start: clockTime(event.startMinute),
        end: clockTime(event.endMinute),
        note: frameNote(event.note),
      })),
  );
}
