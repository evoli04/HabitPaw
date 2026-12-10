import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CoinsService } from '../coins/coins.service';
import { PERFECT_DAY_BONUS } from '../coins/coins.constants';
import {
  addDays,
  FREQUENCIES_BY_WEEKDAY,
  getLocalWeekday,
  toIsoDate,
  toLocalDateOnly,
} from '../habits/habit-schedule';
import { PrismaService } from '../prisma/prisma.service';
import {
  BADGE_CATALOG,
  BadgeDefinition,
  completionBadgesFor,
  STREAK_MILESTONES,
  streakBadgesFor,
} from './badge-catalog';
import { BadgeSummaryDto, BadgesResponseDto } from './dto/badge.dto';
import { CompleteGamificationDto } from './dto/complete-result.dto';
import { StreakResponseDto } from './dto/streak-response.dto';
import {
  STREAK_FREEZE_MAX,
  STREAK_FREEZE_PRICE,
} from './gamification.constants';
import {
  computeGlobalStreak,
  GAMIFICATION_STREAK_LOOKBACK_DAYS,
  hasPerfectDay,
  StreakHabit,
} from './streak';

type Db = Prisma.TransactionClient;

/** What `prepareCompletion` read under the row lock. */
export interface LockedProfile {
  streakFreezes: number;
  longestStreak: number;
  coinBalance: number;
}

interface StreakState {
  today: Date;
  from: Date;
  /** completions per `YYYY-MM-DD` */
  completionCounts: Map<string, number>;
  frozenDays: Set<string>;
  habits: StreakHabit[];
}

function summarize(badge: BadgeDefinition): BadgeSummaryDto {
  return {
    id: badge.id,
    name: badge.name,
    description: badge.description,
    icon: badge.icon,
  };
}

function parseDay(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`);
}

@Injectable()
export class GamificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly coins: CoinsService,
  ) {}

  // ---------------------------------------------------------------- reads

  async getStreak(
    userId: string,
    timeZone = 'UTC',
  ): Promise<StreakResponseDto> {
    await this.backfillIfNeeded(userId, timeZone);

    const profile = await this.prisma.profile.findUnique({
      where: { id: userId },
      select: { streakFreezes: true, longestStreak: true },
    });
    if (!profile) throw new NotFoundException('User not found');

    const state = await this.loadState(this.prisma, userId, timeZone);
    const streak = computeGlobalStreak({
      completedDays: new Set(state.completionCounts.keys()),
      frozenDays: state.frozenDays,
      habits: state.habits,
      today: state.today,
      from: state.from,
      freezesHeld: profile.streakFreezes,
    });

    let lastCompletedOn: string | null = null;
    for (const day of state.completionCounts.keys()) {
      if (lastCompletedOn === null || day > lastCompletedOn) {
        lastCompletedOn = day;
      }
    }

    const weekAgo = toIsoDate(addDays(state.today, -6));
    const recentFreezeDates = [...state.frozenDays]
      .filter((day) => day >= weekAgo)
      .sort();
    const longest = Math.max(profile.longestStreak, streak.longest);

    return {
      today: toIsoDate(state.today),
      current: streak.current,
      longest,
      completedToday: streak.completedToday,
      atRisk: streak.atRisk,
      broken: streak.broken,
      willConsumeFreezes: streak.willConsumeFreezes,
      freezes: {
        held: profile.streakFreezes,
        max: STREAK_FREEZE_MAX,
        price: STREAK_FREEZE_PRICE,
      },
      recentFreezeDates,
      nextMilestone:
        STREAK_MILESTONES.find((milestone) => milestone > streak.current) ??
        null,
      lastCompletedOn,
    };
  }

  async getBadges(
    userId: string,
    timeZone = 'UTC',
  ): Promise<BadgesResponseDto> {
    await this.backfillIfNeeded(userId, timeZone);

    const rows = await this.prisma.userBadge.findMany({
      where: { userId },
      select: { badgeId: true, earnedAt: true, seenAt: true },
    });
    const earned = new Map(rows.map((row) => [row.badgeId, row]));

    const badges = BADGE_CATALOG.map((badge) => {
      const row = earned.get(badge.id);
      return {
        ...summarize(badge),
        category: badge.category,
        earned: row !== undefined,
        earnedAt: row ? row.earnedAt.toISOString() : null,
        seen: row ? row.seenAt !== null : false,
        hint: row ? null : badge.hint,
      };
    });

    return {
      earnedCount: badges.filter((badge) => badge.earned).length,
      total: BADGE_CATALOG.length,
      badges,
    };
  }

  async markBadgesSeen(userId: string, badgeIds: string[]): Promise<void> {
    await this.prisma.userBadge.updateMany({
      where: { userId, badgeId: { in: badgeIds }, seenAt: null },
      data: { seenAt: new Date() },
    });
  }

  // --------------------------------------------------------------- badges

  /**
   * Grants the badges not yet held and returns only the new ones, in catalog
   * order. `INSERT … ON CONFLICT DO NOTHING RETURNING` under the hood
   * (`skipDuplicates`), so concurrent calls cannot award twice and a unique
   * violation never aborts the caller's transaction.
   */
  async awardBadges(
    db: Db,
    userId: string,
    badgeIds: readonly string[],
    options: { silent?: boolean } = {},
  ): Promise<BadgeSummaryDto[]> {
    const wanted = BADGE_CATALOG.filter((badge) => badgeIds.includes(badge.id));
    if (wanted.length === 0) return [];

    const seenAt = options.silent ? new Date() : null;
    const created = await db.userBadge.createManyAndReturn({
      data: wanted.map((badge) => ({ userId, badgeId: badge.id, seenAt })),
      skipDuplicates: true,
      select: { badgeId: true },
    });
    const createdIds = new Set(created.map((row) => row.badgeId));
    return wanted
      .filter((badge) => createdIds.has(badge.id))
      .map((badge) => summarize(badge));
  }

  // ------------------------------------------------------------- backfill

  private async backfillIfNeeded(
    userId: string,
    timeZone: string,
  ): Promise<void> {
    const profile = await this.prisma.profile.findUnique({
      where: { id: userId },
      select: { gamificationBackfilledAt: true },
    });
    if (!profile) throw new NotFoundException('User not found');
    if (profile.gamificationBackfilledAt) return;
    await this.prisma.$transaction((tx) =>
      this.ensureBackfilled(tx, userId, timeZone),
    );
  }

  /**
   * One-time silent catch-up for accounts that predate badges. The
   * `UPDATE … WHERE gamification_backfilled_at IS NULL` claims it, so
   * concurrent callers run it once; everyone else gets `false` immediately.
   * Badges are written with `seenAt = now()` (no toast flood) and no coins are
   * ever paid retroactively.
   *
   * Must run BEFORE the caller's own write (first habit, first completion,
   * first purchase) so that action still counts as new.
   */
  async ensureBackfilled(
    db: Db,
    userId: string,
    timeZone = 'UTC',
  ): Promise<boolean> {
    const claimed = await db.$queryRaw<{ longest_streak: number }[]>`
      update profiles
         set gamification_backfilled_at = now()
       where id = ${userId}::uuid
         and gamification_backfilled_at is null
      returning longest_streak
    `;
    if (claimed.length === 0) return false;

    const today = toLocalDateOnly(new Date(), timeZone);
    const from = addDays(today, -(GAMIFICATION_STREAK_LOOKBACK_DAYS - 1));

    const [habits, completionCount, purchaseCount, completions, freezes] =
      await Promise.all([
        db.habit.findMany({
          where: { userId },
          select: {
            id: true,
            frequency: true,
            createdAt: true,
            isActive: true,
          },
        }),
        db.habitCompletion.count({ where: { userId } }),
        db.coinTransaction.count({ where: { userId, type: 'purchase' } }),
        db.habitCompletion.findMany({
          where: { userId, completionDate: { gte: from, lte: today } },
          select: { habitId: true, completionDate: true },
        }),
        db.streakFreezeUse.findMany({
          where: { userId, date: { gte: from } },
          select: { date: true },
        }),
      ]);

    const completedDays = new Set<string>();
    const completedByHabit = new Map<string, Set<string>>();
    for (const row of completions) {
      const key = toIsoDate(row.completionDate);
      completedDays.add(key);
      const set = completedByHabit.get(row.habitId);
      if (set) set.add(key);
      else completedByHabit.set(row.habitId, new Set([key]));
    }

    const active = habits
      .filter((habit) => habit.isActive)
      .map((habit) => ({
        frequency: habit.frequency,
        bornOn: toLocalDateOnly(habit.createdAt, timeZone),
        completedOn: completedByHabit.get(habit.id) ?? new Set<string>(),
      }));

    const streak = computeGlobalStreak({
      completedDays,
      frozenDays: new Set(freezes.map((row) => toIsoDate(row.date))),
      habits: active,
      today,
      from,
      freezesHeld: 0,
    });
    const longest = Math.max(claimed[0].longest_streak, streak.longest);

    const ids: string[] = [];
    if (habits.length > 0) ids.push('first_habit');
    if (completionCount > 0) ids.push('first_completion');
    ids.push(...completionBadgesFor(completionCount));
    if (purchaseCount > 0) ids.push('first_purchase');
    ids.push(...streakBadgesFor(longest));
    if (hasPerfectDay(active, from, today)) ids.push('first_perfect_day');

    await this.awardBadges(db, userId, ids, { silent: true });
    if (longest > claimed[0].longest_streak) {
      await db.profile.update({
        where: { id: userId },
        data: { longestStreak: longest },
        select: { id: true },
      });
    }
    return true;
  }

  // ----------------------------------------------------------- completion

  /**
   * First step of a completion transaction: locks the profile row (so two
   * simultaneous completions of one user run one after the other and the
   * freeze/bonus/badge decisions never race) and backfills old accounts
   * BEFORE the new completion exists.
   */
  async prepareCompletion(
    tx: Db,
    userId: string,
    timeZone = 'UTC',
  ): Promise<LockedProfile> {
    const rows = await tx.$queryRaw<
      {
        streakFreezes: number;
        longestStreak: number;
        coinBalance: number;
        backfilledAt: Date | null;
      }[]
    >`
      select streak_freezes as "streakFreezes",
             longest_streak as "longestStreak",
             coin_balance as "coinBalance",
             gamification_backfilled_at as "backfilledAt"
        from profiles
       where id = ${userId}::uuid
         for update
    `;
    if (rows.length === 0) throw new NotFoundException('User not found');

    const [row] = rows;
    if (row.backfilledAt === null) {
      await this.ensureBackfilled(tx, userId, timeZone);
      const refreshed = await tx.profile.findUniqueOrThrow({
        where: { id: userId },
        select: { longestStreak: true },
      });
      row.longestStreak = refreshed.longestStreak;
    }
    return {
      streakFreezes: row.streakFreezes,
      longestStreak: row.longestStreak,
      coinBalance: row.coinBalance,
    };
  }

  /**
   * Everything that follows a NEWLY inserted completion, inside the same
   * transaction: freeze consumption, longest-streak cache, perfect-day bonus
   * and badges. Never called for an `alreadyCompleted` repeat.
   */
  async afterCompletion(
    tx: Db,
    userId: string,
    timeZone: string,
    profile: LockedProfile,
  ): Promise<CompleteGamificationDto> {
    const now = new Date();
    const state = await this.loadState(tx, userId, timeZone, now);
    const todayKey = toIsoDate(state.today);
    const completedAfter = new Set(state.completionCounts.keys());

    // This completion is already inserted. If it is the day's only one, the
    // state "before" has no completion today.
    const completedBefore = new Set(completedAfter);
    if ((state.completionCounts.get(todayKey) ?? 0) <= 1) {
      completedBefore.delete(todayKey);
    }

    const frozenDays = new Set(state.frozenDays);
    const base = {
      habits: state.habits,
      today: state.today,
      from: state.from,
    };
    const before = computeGlobalStreak({
      ...base,
      completedDays: completedBefore,
      frozenDays,
      freezesHeld: profile.streakFreezes,
    });

    // Lazy freeze spending: only when the user comes back, and only when the
    // freezes in hand cover the whole gap (otherwise the streak is gone anyway
    // and a freeze would be wasted).
    let freezesHeld = profile.streakFreezes;
    const freezesConsumed: string[] = [];
    if (!before.completedToday && before.willConsumeFreezes > 0) {
      const spent = before.willConsumeFreezes;
      const rows = await tx.$queryRaw<{ streak_freezes: number }[]>`
        update profiles
           set streak_freezes = streak_freezes - ${spent}
         where id = ${userId}::uuid
           and streak_freezes >= ${spent}
        returning streak_freezes
      `;
      if (rows.length > 0) {
        freezesHeld = rows[0].streak_freezes;
        await tx.streakFreezeUse.createMany({
          data: before.gapDates.map((day) => ({ userId, date: parseDay(day) })),
          skipDuplicates: true,
        });
        for (const day of before.gapDates) {
          frozenDays.add(day);
          freezesConsumed.push(day);
        }
      }
    }

    const after = computeGlobalStreak({
      ...base,
      completedDays: completedAfter,
      frozenDays,
      freezesHeld,
    });
    const longest = Math.max(profile.longestStreak, after.longest);
    if (longest > profile.longestStreak) {
      await tx.profile.update({
        where: { id: userId },
        data: { longestStreak: longest },
        select: { id: true },
      });
    }

    const perfect = await this.isPerfectDay(
      tx,
      userId,
      state.today,
      now,
      timeZone,
    );
    const bonusAwarded = perfect
      ? await this.coins.awardPerfectDayBonus(tx, userId, state.today)
      : false;

    const completionCount = await tx.habitCompletion.count({
      where: { userId },
    });
    const candidates = [
      'first_completion',
      ...completionBadgesFor(completionCount),
      ...streakBadgesFor(Math.max(after.current, longest)),
    ];
    if (perfect) candidates.push('first_perfect_day');
    const newBadges = await this.awardBadges(tx, userId, candidates);

    const milestones = newBadges
      .filter((badge) => badge.id.startsWith('streak_'))
      .map((badge) => Number(badge.id.slice('streak_'.length)));

    return {
      streak: {
        previous: before.current,
        current: after.current,
        longest,
        extendedToday: !before.completedToday,
        freezesConsumed,
        freezesHeld,
      },
      perfectDay: {
        achieved: perfect,
        bonusAwarded,
        bonus: PERFECT_DAY_BONUS,
      },
      milestone: milestones.length > 0 ? Math.max(...milestones) : null,
      newBadges,
      balance: profile.coinBalance + (bonusAwarded ? PERFECT_DAY_BONUS : 0),
    };
  }

  /** Every habit due today (same filter as `GET /habits/today`) is done, and at least one is due. */
  private async isPerfectDay(
    db: Db,
    userId: string,
    today: Date,
    now: Date,
    timeZone: string,
  ): Promise<boolean> {
    const due = {
      isActive: true,
      frequency: { in: FREQUENCIES_BY_WEEKDAY[getLocalWeekday(now, timeZone)] },
    };
    const [total, done] = await Promise.all([
      db.habit.count({ where: { userId, ...due } }),
      db.habitCompletion.count({
        where: { userId, completionDate: today, habit: due },
      }),
    ]);
    return total >= 1 && done >= total;
  }

  private async loadState(
    db: Db,
    userId: string,
    timeZone: string,
    now: Date = new Date(),
  ): Promise<StreakState> {
    const today = toLocalDateOnly(now, timeZone);
    const from = addDays(today, -(GAMIFICATION_STREAK_LOOKBACK_DAYS - 1));

    const [grouped, frozen, habits] = await Promise.all([
      db.habitCompletion.groupBy({
        by: ['completionDate'],
        where: { userId, completionDate: { gte: from, lte: today } },
        _count: { _all: true },
      }),
      db.streakFreezeUse.findMany({
        where: { userId, date: { gte: from, lte: today } },
        select: { date: true },
      }),
      db.habit.findMany({
        where: { userId, isActive: true },
        select: { frequency: true, createdAt: true },
      }),
    ]);

    return {
      today,
      from,
      completionCounts: new Map(
        grouped.map((row) => [toIsoDate(row.completionDate), row._count._all]),
      ),
      frozenDays: new Set(frozen.map((row) => toIsoDate(row.date))),
      habits: habits.map((habit) => ({
        frequency: habit.frequency,
        bornOn: toLocalDateOnly(habit.createdAt, timeZone),
      })),
    };
  }
}
