import { HabitFrequency } from '@prisma/client';
import { eachDay, isScheduledOn, toIsoDate } from '../habits/habit-schedule';

/**
 * How far back the global streak looks, in days including today. Larger than
 * the 365-day habit streak window so a 365-day milestone can be reached;
 * longer runs are remembered by `Profile.longestStreak`.
 */
export const GAMIFICATION_STREAK_LOOKBACK_DAYS = 730;

export interface StreakHabit {
  frequency: HabitFrequency;
  /** Local day the habit was created (UTC midnight) — scheduled from here on. */
  bornOn: Date;
}

export interface GlobalStreakInput {
  /** `YYYY-MM-DD` days with at least one completion. */
  completedDays: ReadonlySet<string>;
  /** `YYYY-MM-DD` days a streak freeze already covers. */
  frozenDays: ReadonlySet<string>;
  /** Active habits. */
  habits: readonly StreakHabit[];
  /** Local today (UTC midnight). */
  today: Date;
  /** First day looked at (UTC midnight, inclusive). */
  from: Date;
  freezesHeld: number;
}

export interface GlobalStreak {
  current: number;
  longest: number;
  completedToday: boolean;
  /** Unfrozen missed days between the last hit/frozen day and today. */
  pendingGap: number;
  /** The missed days themselves, oldest first (what a freeze would cover). */
  gapDates: string[];
  /** Hits in the run that ended before the gap (what a freeze would save). */
  previousRun: number;
  atRisk: boolean;
  broken: boolean;
  willConsumeFreezes: number;
}

type DayStatus = 'hit' | 'frozen' | 'rest' | 'miss';

/**
 * The "at least one habit a day" streak.
 *
 * Per day: `hit` (any completion) > `frozen` (a freeze covers it) > `rest`
 * (no active habit was due) > `miss`. Only `hit` counts; `frozen` and `rest`
 * neither extend nor break a run; `miss` breaks it. An unfinished today never
 * breaks it. If the days since the last hit hold `pendingGap` misses and the
 * user has enough freezes, the streak is still alive (`willConsumeFreezes`).
 */
export function computeGlobalStreak({
  completedDays,
  frozenDays,
  habits,
  today,
  from,
  freezesHeld,
}: GlobalStreakInput): GlobalStreak {
  const days = eachDay(from, today);
  const keys = days.map(toIsoDate);

  const statuses: DayStatus[] = days.map((day, index) => {
    const key = keys[index];
    if (completedDays.has(key)) return 'hit';
    if (frozenDays.has(key)) return 'frozen';
    const due = habits.some(
      (habit) => habit.bornOn <= day && isScheduledOn(habit.frequency, day),
    );
    return due ? 'miss' : 'rest';
  });

  let longest = 0;
  let run = 0;
  for (const status of statuses) {
    if (status === 'hit') {
      run += 1;
      if (run > longest) longest = run;
    } else if (status === 'miss') {
      run = 0;
    }
  }

  const todayIndex = statuses.length - 1;
  const completedToday = statuses[todayIndex] === 'hit';

  // Walk back from yesterday over misses and rest days to the last hit/frozen day.
  let index = todayIndex - 1;
  const gapDates: string[] = [];
  while (
    index >= 0 &&
    (statuses[index] === 'miss' || statuses[index] === 'rest')
  ) {
    if (statuses[index] === 'miss') gapDates.unshift(keys[index]);
    index -= 1;
  }

  // The run that ended there (frozen and rest days are transparent).
  let previousRun = 0;
  for (let i = index; i >= 0; i -= 1) {
    if (statuses[i] === 'hit') previousRun += 1;
    else if (statuses[i] === 'miss') break;
  }

  const gap = gapDates.length;
  let current = completedToday ? 1 : 0;
  let pendingGap = 0;
  let willConsumeFreezes = 0;
  let broken = false;

  if (gap === 0) {
    current += previousRun;
  } else if (!completedToday) {
    pendingGap = gap;
    if (previousRun > 0 && gap <= freezesHeld) {
      current = previousRun;
      willConsumeFreezes = gap;
    } else {
      broken = previousRun > 0;
    }
  }
  // gap > 0 and completed today: the unfrozen gap already ended the old run;
  // the streak restarted today.

  return {
    current,
    longest: Math.max(longest, current),
    completedToday,
    pendingGap,
    gapDates: completedToday ? [] : gapDates,
    previousRun,
    atRisk: !completedToday && current > 0,
    broken,
    willConsumeFreezes,
  };
}

/**
 * True when some day in the window had every then-due active habit completed
 * (at least one due). Used by the backfill to decide `first_perfect_day`.
 */
export function hasPerfectDay(
  habits: readonly (StreakHabit & { completedOn: ReadonlySet<string> })[],
  from: Date,
  to: Date,
): boolean {
  for (const day of eachDay(from, to)) {
    const key = toIsoDate(day);
    let due = 0;
    let done = 0;
    for (const habit of habits) {
      if (habit.bornOn > day || !isScheduledOn(habit.frequency, day)) continue;
      due += 1;
      if (habit.completedOn.has(key)) done += 1;
    }
    if (due > 0 && done === due) return true;
  }
  return false;
}
