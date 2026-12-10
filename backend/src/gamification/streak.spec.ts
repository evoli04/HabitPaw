import { HabitFrequency } from '@prisma/client';
import { addDays, toIsoDate, toUtcDateOnly } from '../habits/habit-schedule';
import {
  computeGlobalStreak,
  GAMIFICATION_STREAK_LOOKBACK_DAYS,
  hasPerfectDay,
  StreakHabit,
} from './streak';

/** Wednesday, so weekday/weekend cases below can rely on it. */
const TODAY = toUtcDateOnly(new Date('2026-08-12T15:30:00.000Z'));

function ago(amount: number): Date {
  return addDays(TODAY, -amount);
}

function keys(...daysAgo: number[]): Set<string> {
  return new Set(daysAgo.map((amount) => toIsoDate(ago(amount))));
}

function range(from: number, to: number): number[] {
  const out: number[] = [];
  for (let n = from; n <= to; n += 1) out.push(n);
  return out;
}

const DAILY: StreakHabit = {
  frequency: HabitFrequency.daily,
  bornOn: ago(900),
};

interface Scenario {
  hits?: number[];
  frozen?: number[];
  habits?: StreakHabit[];
  held?: number;
  lookback?: number;
}

function streak({
  hits = [],
  frozen = [],
  habits = [DAILY],
  held = 0,
  lookback = 30,
}: Scenario) {
  return computeGlobalStreak({
    completedDays: keys(...hits),
    frozenDays: keys(...frozen),
    habits,
    today: TODAY,
    from: ago(lookback - 1),
    freezesHeld: held,
  });
}

describe('computeGlobalStreak', () => {
  it('runs on a Wednesday (the weekday cases rely on it)', () => {
    expect(TODAY.getUTCDay()).toBe(3);
  });

  it('is all zeros for an empty history without habits', () => {
    expect(streak({ habits: [] })).toEqual({
      current: 0,
      longest: 0,
      completedToday: false,
      pendingGap: 0,
      gapDates: [],
      previousRun: 0,
      atRisk: false,
      broken: false,
      willConsumeFreezes: 0,
    });
  });

  it('is 0, not broken, for a habit-holder who never completed anything', () => {
    const result = streak({});
    expect(result.current).toBe(0);
    expect(result.longest).toBe(0);
    expect(result.broken).toBe(false);
    expect(result.atRisk).toBe(false);
  });

  it('counts an unbroken run ending today', () => {
    const result = streak({ hits: range(0, 9) });
    expect(result).toMatchObject({
      current: 10,
      longest: 10,
      completedToday: true,
      atRisk: false,
      broken: false,
      pendingGap: 0,
    });
  });

  it('keeps the run alive while today is unfinished and marks it at risk', () => {
    const result = streak({ hits: range(1, 6) });
    expect(result).toMatchObject({
      current: 6,
      longest: 6,
      completedToday: false,
      atRisk: true,
      broken: false,
      pendingGap: 0,
    });
  });

  it('a single missed day with no freeze restarts the run at today', () => {
    // done today, missed yesterday, done 2..4 days ago
    const result = streak({ hits: [0, 2, 3, 4] });
    expect(result.current).toBe(1);
    expect(result.longest).toBe(3);
    expect(result.broken).toBe(false);
    expect(result.pendingGap).toBe(0);
  });

  it('is broken when today is unfinished, a day was missed and no freeze is held', () => {
    const result = streak({ hits: range(2, 5) });
    expect(result).toMatchObject({
      current: 0,
      longest: 4,
      broken: true,
      pendingGap: 1,
      previousRun: 4,
      willConsumeFreezes: 0,
      atRisk: false,
    });
  });

  it('stays alive when a held freeze covers the pending gap', () => {
    const result = streak({ hits: range(2, 5), held: 1 });
    expect(result).toMatchObject({
      current: 4,
      broken: false,
      pendingGap: 1,
      willConsumeFreezes: 1,
      atRisk: true,
      gapDates: [toIsoDate(ago(1))],
    });
  });

  it('breaks when the pending gap is larger than the freezes held', () => {
    // missed 1, 2 and 3 days ago; two freezes cannot cover three days
    const result = streak({ hits: range(4, 8), held: 2 });
    expect(result).toMatchObject({
      current: 0,
      broken: true,
      pendingGap: 3,
      willConsumeFreezes: 0,
    });
  });

  it('survives exactly as many missed days as freezes held', () => {
    const result = streak({ hits: range(4, 8), held: 3 });
    expect(result).toMatchObject({
      current: 5,
      willConsumeFreezes: 3,
      broken: false,
    });
    expect(result.gapDates).toHaveLength(3);
  });

  it('does not offer a freeze when there was no run to save', () => {
    const result = streak({ hits: [], held: 2 });
    expect(result).toMatchObject({
      current: 0,
      broken: false,
      willConsumeFreezes: 0,
    });
  });

  it('bridges a frozen day without counting it', () => {
    const result = streak({ hits: [0, 1, 3, 4], frozen: [2] });
    expect(result.current).toBe(4);
    expect(result.longest).toBe(4);
  });

  it('a frozen day ends the pending gap scan like a hit does', () => {
    // yesterday frozen, hits before it, today unfinished
    const result = streak({ hits: [2, 3], frozen: [1] });
    expect(result).toMatchObject({ current: 2, pendingGap: 0, atRisk: true });
  });

  it('ignores rest days (nothing scheduled) in both directions', () => {
    // Weekdays-only habit. Today Wed; Mon/Tue done, Sat/Sun are rest, Fri done.
    const weekdays: StreakHabit = {
      frequency: HabitFrequency.weekdays,
      bornOn: ago(900),
    };
    const result = streak({ hits: [1, 2, 5], habits: [weekdays] });
    expect(result.current).toBe(3);
    expect(result.broken).toBe(false);
    expect(result.pendingGap).toBe(0);
  });

  it('still breaks on a missed weekday of a weekdays habit', () => {
    const weekdays: StreakHabit = {
      frequency: HabitFrequency.weekdays,
      bornOn: ago(900),
    };
    // Mon (2 ago) missed, Tue (1 ago) done, today pending; the older hits
    // (Sun, Sat, Fri) sit behind the missed Monday.
    const result = streak({ hits: [1, 3, 4, 5], habits: [weekdays] });
    expect(result.current).toBe(1);
    expect(result.broken).toBe(false);
  });

  it('does not count days before a habit existed as missed', () => {
    const young: StreakHabit = {
      frequency: HabitFrequency.daily,
      bornOn: ago(2),
    };
    const result = streak({ hits: [1, 2], habits: [young] });
    expect(result.current).toBe(2);
    expect(result.broken).toBe(false);
  });

  it('counts a completion on a day the (since paused) habit was the only one due', () => {
    // No active habits left, but history still counts as hits.
    const result = streak({ hits: range(0, 4), habits: [] });
    expect(result.current).toBe(5);
  });

  it('treats every day as rest when all habits are paused: no growth, no break', () => {
    const result = streak({ hits: [5, 6, 7], habits: [] });
    expect(result.current).toBe(3);
    expect(result.broken).toBe(false);
  });

  it('a completion today with an unfrozen gap behind it restarts at 1', () => {
    const result = streak({ hits: [0, 3, 4, 5], held: 2 });
    expect(result).toMatchObject({
      current: 1,
      pendingGap: 0,
      willConsumeFreezes: 0,
      broken: false,
      gapDates: [],
    });
  });

  it('reports the longest run even after a break', () => {
    const result = streak({ hits: [0, ...range(5, 14)], lookback: 30 });
    expect(result.longest).toBe(10);
    expect(result.current).toBe(1);
  });

  it('stops at the lookback window (730 days)', () => {
    const lookback = GAMIFICATION_STREAK_LOOKBACK_DAYS;
    const result = streak({ hits: range(0, 799), lookback });
    expect(result.current).toBe(730);
    expect(result.longest).toBe(730);
  });
});

describe('hasPerfectDay', () => {
  const from = ago(6);
  const withDays = (frequency: HabitFrequency, days: number[]) => ({
    frequency,
    bornOn: ago(30),
    completedOn: keys(...days),
  });

  it('is false with no habits or nothing completed', () => {
    expect(hasPerfectDay([], from, TODAY)).toBe(false);
    expect(
      hasPerfectDay([withDays(HabitFrequency.daily, [])], from, TODAY),
    ).toBe(false);
  });

  it('is true when one day had every due habit done', () => {
    expect(
      hasPerfectDay(
        [
          withDays(HabitFrequency.daily, [3]),
          withDays(HabitFrequency.daily, [3, 4]),
        ],
        from,
        TODAY,
      ),
    ).toBe(true);
  });

  it('is false when every day had a habit left over', () => {
    expect(
      hasPerfectDay(
        [
          withDays(HabitFrequency.daily, [1, 2]),
          withDays(HabitFrequency.daily, [3, 4]),
        ],
        from,
        TODAY,
      ),
    ).toBe(false);
  });

  it('only counts habits due that weekday', () => {
    // Weekends habit alone: Sat (4 ago) done -> perfect.
    expect(
      hasPerfectDay([withDays(HabitFrequency.weekends, [4])], from, TODAY),
    ).toBe(true);
  });
});
