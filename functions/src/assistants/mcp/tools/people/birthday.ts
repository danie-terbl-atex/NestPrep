import { daysInMonth, isoDate } from '../../../../calendar_sync/zoned_time';

/**
 * A member's birthday as the app reads it (birthdays ADR-0001; assistants
 * ADR-0007): the Dart `Birthday`, stored as `YYYY-MM-DD` or, where the
 * household does not know the year, `--MM-DD`.
 */
export interface Birthday {
  readonly month: number;
  readonly day: number;
  readonly year: number | null;
}

const WITH_YEAR = /^(\d{4})-(\d{2})-(\d{2})$/;
const WITHOUT_YEAR = /^--(\d{2})-(\d{2})$/;

/** Any leap year: what makes 29 February a real day when no year says otherwise. */
const A_LEAP_YEAR = 2000;

/**
 * The stored value as the Dart `BirthdayConverter` reads it: either shape,
 * a real day of that month, and anything else no birthday at all (`BE-10`).
 */
export function parseBirthday(stored: unknown): Birthday | null {
  if (typeof stored !== 'string') return null;
  const withYear = WITH_YEAR.exec(stored);
  const withoutYear = WITHOUT_YEAR.exec(stored);
  const [year, month, day] =
    withYear !== null
      ? [Number(withYear[1]), Number(withYear[2]), Number(withYear[3])]
      : withoutYear !== null
        ? [null, Number(withoutYear[1]), Number(withoutYear[2])]
        : [null, 0, 0];
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year ?? A_LEAP_YEAR, month)) return null;
  return { month, day, year };
}

export function birthdayText(birthday: Birthday): string {
  const monthDay = `${String(birthday.month).padStart(2, '0')}-${String(birthday.day).padStart(2, '0')}`;
  return birthday.year === null
    ? `--${monthDay}`
    : `${String(birthday.year).padStart(4, '0')}-${monthDay}`;
}

/**
 * The day the birthday is kept on in [year]: 29 February falls back to the
 * 28th in a year without one, never forward into March (birthdays ADR-0001).
 */
export function occurrenceIn(birthday: Birthday, year: number): string {
  return isoDate(year, birthday.month, Math.min(birthday.day, daysInMonth(year, birthday.month)));
}

/** The age turned on the occurrence in [year]; null without a birth year or before birth. */
export function ageTurningIn(birthday: Birthday, year: number): number | null {
  if (birthday.year === null) return null;
  const age = year - birthday.year;
  return age < 0 ? null : age;
}

/** The next occurrence on or after [today] (`YYYY-MM-DD`), and the age turned on it. */
export function nextBirthday(
  birthday: Birthday,
  today: string,
): { date: string; turning: number | null } {
  const year = Number(today.slice(0, 4));
  const thisYear = occurrenceIn(birthday, year);
  const nextYear = thisYear >= today ? year : year + 1;
  return { date: occurrenceIn(birthday, nextYear), turning: ageTurningIn(birthday, nextYear) };
}

/** Every birthday occurrence from [from] to [to], both `YYYY-MM-DD` and included. */
export function occurrencesBetween(
  birthday: Birthday,
  from: string,
  to: string,
): { date: string; turning: number | null }[] {
  const occurrences: { date: string; turning: number | null }[] = [];
  for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year++) {
    const date = occurrenceIn(birthday, year);
    if (date >= from && date <= to)
      occurrences.push({ date, turning: ageTurningIn(birthday, year) });
  }
  return occurrences;
}
