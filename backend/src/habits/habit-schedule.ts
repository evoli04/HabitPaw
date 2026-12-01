import { HabitFrequency } from '@prisma/client';

/**
 * Which frequencies are due on a given weekday, keyed by `Date#getUTCDay()`
 * (0 = Sunday ... 6 = Saturday).
 *
 * Shared by `HabitsService` (today's list) and `ProgressService` (historical
 * day-by-day stats) so both answer "was this habit due on that day?" the same
 * way. Keeping two copies is how the two screens silently drift apart.
 */
export const FREQUENCIES_BY_WEEKDAY: Record<number, HabitFrequency[]> = {
  0: [HabitFrequency.daily, HabitFrequency.weekends], // Sunday
  1: [HabitFrequency.daily, HabitFrequency.weekdays],
  2: [HabitFrequency.daily, HabitFrequency.weekdays],
  3: [HabitFrequency.daily, HabitFrequency.weekdays],
  4: [HabitFrequency.daily, HabitFrequency.weekdays],
  5: [HabitFrequency.daily, HabitFrequency.weekdays],
  6: [HabitFrequency.daily, HabitFrequency.weekends], // Saturday
};

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/**
 * How far back streaks are allowed to reach, in days including today.
 * Deliberately larger than any chart range: a 30-day streak must still be
 * reportable while the user is looking at the 7-day view.
 *
 * Shared by `/progress` and `/habits/:id/streak` so both stop at the same day.
 */
export const STREAK_LOOKBACK_DAYS = 365;

function formatDatePartsInTimeZone(
  date: Date,
  timeZone: string,
): { year: number; month: number; day: number; weekday: number } {
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
    });
  } catch {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
    });
  }

  const parts = formatter.formatToParts(date);
  let year = 0;
  let month = 0;
  let day = 0;
  let weekday = 0;

  for (const part of parts) {
    if (part.type === 'year') year = Number(part.value);
    else if (part.type === 'month') month = Number(part.value);
    else if (part.type === 'day') day = Number(part.value);
    else if (part.type === 'weekday') {
      weekday = WEEKDAY_INDEX[part.value] ?? 0;
    }
  }

  return { year, month, day, weekday };
}

/** True when a habit with `frequency` is due on `day` (calendar date at UTC midnight). */
export function isScheduledOn(frequency: HabitFrequency, day: Date): boolean {
  return FREQUENCIES_BY_WEEKDAY[day.getUTCDay()].includes(frequency);
}

/**
 * Local calendar day in `timeZone` expressed as UTC midnight — the canonical
 * shape for comparing against a Prisma `@db.Date` column.
 */
export function toLocalDateOnly(
  date: Date = new Date(),
  timeZone = 'UTC',
): Date {
  const parts = formatDatePartsInTimeZone(date, timeZone);
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
}

/** Local day of week (0 = Sunday .. 6 = Saturday) for `date` in `timeZone`. */
export function getLocalWeekday(
  date: Date = new Date(),
  timeZone = 'UTC',
): number {
  return formatDatePartsInTimeZone(date, timeZone).weekday;
}

/**
 * UTC midnight of the given instant — the canonical shape for anything compared
 * against a Prisma `@db.Date` column. Defaults to now.
 */
export function toUtcDateOnly(date: Date = new Date()): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

/** `YYYY-MM-DD` — the wire format every date in the progress payload uses. */
export function toIsoDate(day: Date): string {
  return day.toISOString().slice(0, 10);
}

/** `day` shifted by whole days, still at UTC midnight. */
export function addDays(day: Date, amount: number): Date {
  return new Date(
    Date.UTC(
      day.getUTCFullYear(),
      day.getUTCMonth(),
      day.getUTCDate() + amount,
    ),
  );
}

/** UTC midnight on the 1st of `day`'s month. */
export function startOfUtcMonth(day: Date): Date {
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 1));
}

/** Every UTC-midnight day from `start` to `end`, both inclusive. */
export function eachDay(start: Date, end: Date): Date[] {
  const days: Date[] = [];
  for (let day = start; day <= end; day = addDays(day, 1)) {
    days.push(day);
  }
  return days;
}
