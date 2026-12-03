import { addDays } from '../../../../calendar_sync/zoned_time';
import { isOccurrence } from '../../../../chore_points/occurrence_check';
import { dayNumber } from '../../../../documents/expiry_schedule';
import type { CustodySchedule, Side } from '../../../../coparent/schedule_schema';

/**
 * The parenting schedule expanded into days on the server (household
 * ADR-0004; assistants ADR-0007) — the TypeScript port of the app's
 * `custody_days.dart`. Each block is a weekly rule, every `cycleWeeks` weeks,
 * first falling in its week of the cycle, expanded by `isOccurrence`, the
 * server's copy of the recurrence model; an accepted swap's day wins over the
 * blocks; an override this build cannot read is ignored. A day is a handover
 * when the day before it was in the other home.
 * `test/unit/assistants/custody_days.test.ts` walks the Dart test's cases.
 */

export interface CustodyDay {
  readonly date: string;
  readonly side: Side;
  readonly isHandover: boolean;
}

/** The schedule's own shape, without the refinements a stored one already passed. */
export type CustodyScheduleShape = Pick<CustodySchedule, 'startsOn' | 'cycleWeeks' | 'blocks'>;

function sideOf(name: unknown): Side | null {
  return name === 'a' || name === 'b' ? name : null;
}

/** The home on every day from [from] to [to] (`YYYY-MM-DD`, inclusive) the schedule reaches. */
export function custodySidesBetween(
  schedule: CustodyScheduleShape,
  overrides: Readonly<Record<string, unknown>>,
  from: string,
  to: string,
): Record<string, Side> {
  const sides: Record<string, Side> = {};
  if (to < from) return sides;
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  for (const block of schedule.blocks) {
    const firstDate = addDays(schedule.startsOn, block.weekOffset * 7);
    const rule = {
      frequency: 'weekly' as const,
      interval: schedule.cycleWeeks,
      weekdays: [...block.weekdays],
      until: null,
    };
    for (const day of days) {
      if (isOccurrence(firstDate, rule, day)) sides[day] = block.side;
    }
  }
  for (const [iso, name] of Object.entries(overrides)) {
    const side = sideOf(name);
    if (side === null || dayNumber(iso) === undefined || iso < from || iso > to) continue;
    sides[iso] = side;
  }
  return sides;
}

/**
 * Every day from [from] to [to] the child has a home, in order, each knowing
 * whether it is a handover. The day before [from] is read too, so the first
 * day of a window is a handover when it should be.
 */
export function custodyDaysBetween(
  schedule: CustodyScheduleShape,
  overrides: Readonly<Record<string, unknown>>,
  from: string,
  to: string,
): CustodyDay[] {
  const sides = custodySidesBetween(schedule, overrides, addDays(from, -1), to);
  const days: CustodyDay[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const side = sides[date];
    if (side === undefined) continue;
    const before = sides[addDays(date, -1)];
    days.push({ date, side, isHandover: before !== undefined && before !== side });
  }
  return days;
}
