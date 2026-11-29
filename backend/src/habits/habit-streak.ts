import { HabitFrequency } from '@prisma/client';
import { eachDay, isScheduledOn, toIsoDate } from './habit-schedule';

export interface HabitStreakInput {
  frequency: HabitFrequency;
  /** UTC-midnight day the habit was created — it counts as scheduled from here on. */
  bornOn: Date;
  /** `YYYY-MM-DD` keys of the days this habit was completed on. */
  completedOn: ReadonlySet<string>;
  /** First day looked at (UTC midnight, inclusive) — the lookback limit. */
  from: Date;
  /** Last day looked at (UTC midnight, inclusive) — today. */
  to: Date;
}

export interface HabitStreak {
  current: number;
  longest: number;
}

/** `skip` = the habit was not due that day, so it neither extends nor breaks a streak. */
type DayStatus = 'hit' | 'miss' | 'skip';

/**
 * Streaks of one habit, counted over the days it was due.
 *
 * The run-counting deliberately mirrors `computeStreaks` in
 * `progress.service.ts`, which does the same for "every habit done" days, so
 * the per-habit number and the overall number follow the same rules.
 */
export function computeHabitStreak({
  frequency,
  bornOn,
  completedOn,
  from,
  to,
}: HabitStreakInput): HabitStreak {
  const statuses: DayStatus[] = eachDay(from, to).map((day) => {
    // A habit created last Tuesday was not "missed" the Monday before it.
    if (day < bornOn || !isScheduledOn(frequency, day)) return 'skip';
    return completedOn.has(toIsoDate(day)) ? 'hit' : 'miss';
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

  // Today is usually still in progress. Treating an unfinished today as a break
  // would show every user a 0 streak until they close out the day.
  let index = statuses.length - 1;
  if (index >= 0 && statuses[index] === 'miss') index -= 1;

  let current = 0;
  for (; index >= 0; index -= 1) {
    const status = statuses[index];
    if (status === 'hit') current += 1;
    else if (status === 'miss') break;
  }

  return { current, longest };
}
