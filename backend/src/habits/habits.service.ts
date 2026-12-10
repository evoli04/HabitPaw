import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CoinsService } from '../coins/coins.service';
import { ClaimRewardResponseDto } from '../coins/dto/claim-reward.dto';
import { GAMIFICATION_TX_OPTIONS } from '../gamification/gamification.constants';
import { GamificationService } from '../gamification/gamification.service';
import { BadgeSummaryDto } from '../gamification/dto/badge.dto';
import { HabitCompletionResponseDto } from '../gamification/dto/complete-result.dto';
import { CreateHabitDto } from './dto/create-habit.dto';
import { UpdateHabitDto } from './dto/update-habit.dto';
import { HabitStreakResponseDto } from './dto/habit-streak.dto';
import {
  addDays,
  FREQUENCIES_BY_WEEKDAY,
  getLocalWeekday,
  STREAK_LOOKBACK_DAYS,
  toIsoDate,
  toLocalDateOnly,
} from './habit-schedule';
import { computeHabitStreak } from './habit-streak';

function toTimeDate(value?: string | null): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return new Date(`1970-01-01T${value}:00.000Z`);
}

function todayDateOnly(timeZone = 'UTC'): Date {
  return toLocalDateOnly(new Date(), timeZone);
}

@Injectable()
export class HabitsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly coins: CoinsService,
    private readonly gamification: GamificationService,
  ) {}

  /**
   * Creates a habit. The response is the habit row plus `newBadges` (e.g.
   * `first_habit`); the old accounts' backfill runs first so they stay silent.
   */
  create(userId: string, dto: CreateHabitDto, timeZone = 'UTC') {
    return this.prisma.$transaction(async (tx) => {
      await this.gamification.ensureBackfilled(tx, userId, timeZone);
      const habit = await tx.habit.create({
        data: {
          userId,
          title: dto.title,
          description: dto.description,
          frequency: dto.frequency,
          reminderTime: toTimeDate(dto.reminderTime),
        },
      });
      const newBadges: BadgeSummaryDto[] = await this.gamification.awardBadges(
        tx,
        userId,
        ['first_habit'],
      );
      return { ...habit, newBadges };
    }, GAMIFICATION_TX_OPTIONS);
  }

  /**
   * Creates several habits and awards `first_habit`, in one transaction
   * (the caller's, or a new one). The rows are returned, which Prisma's own
   * `createMany` cannot do.
   */
  async createMany(
    userId: string,
    dtos: CreateHabitDto[],
    tx?: Prisma.TransactionClient,
  ) {
    const run = async (client: Prisma.TransactionClient) => {
      // Backfill before the habits exist so `first_habit` is still "new" for a
      // fresh account and silent for an old one.
      await this.gamification.ensureBackfilled(client, userId);
      const created = await Promise.all(
        dtos.map((dto) =>
          client.habit.create({
            data: {
              userId,
              title: dto.title,
              description: dto.description,
              frequency: dto.frequency,
              reminderTime: toTimeDate(dto.reminderTime),
            },
          }),
        ),
      );
      // The AI-accept response stays a plain array; a new badge is picked up
      // by the client through `GET /gamification/badges` (`seen: false`).
      await this.gamification.awardBadges(client, userId, ['first_habit']);
      return created;
    };

    if (tx) return run(tx);
    return this.prisma.$transaction(run, GAMIFICATION_TX_OPTIONS);
  }

  findAll(userId: string) {
    return this.prisma.habit.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOneOrThrow(userId: string, id: string) {
    const habit = await this.prisma.habit.findFirst({ where: { id, userId } });
    if (!habit) throw new NotFoundException('Habit not found');
    return habit;
  }

  /**
   * Ownership is part of the `where`, so this is one `UPDATE … RETURNING`
   * instead of `findOneOrThrow` + `update`. No matching row (unknown id or
   * someone else's habit) makes Prisma throw P2025, mapped to a 404.
   *
   * Not `updateManyAndReturn`: Prisma wraps that in BEGIN/COMMIT, three
   * round trips instead of one.
   */
  async update(userId: string, id: string, dto: UpdateHabitDto) {
    try {
      return await this.prisma.habit.update({
        where: { id, userId },
        data: {
          title: dto.title,
          description: dto.description,
          frequency: dto.frequency,
          reminderTime: toTimeDate(dto.reminderTime),
          isActive: dto.isActive,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Habit not found');
      }
      throw error;
    }
  }

  /** Same pattern as `update`: one `DELETE … WHERE id AND user_id`. */
  async remove(userId: string, id: string) {
    const { count } = await this.prisma.habit.deleteMany({
      where: { id, userId },
    });
    if (count === 0) throw new NotFoundException('Habit not found');
  }

  /**
   * Marks the habit done for today. Idempotent: a second call returns the
   * existing completion with `alreadyCompleted: true` and no side effects.
   *
   * One transaction. The profile row is locked first (and an old account is
   * backfilled), then one statement does the insert:
   *
   * - `owned` carries the ownership check: for someone else's habit (or an
   *   unknown id) it is empty, nothing is inserted and the result is a 404.
   * - `ins` is empty when today's row already exists (ON CONFLICT). All CTEs
   *   see the same snapshot, so the final `UNION ALL` branch finds that
   *   pre-existing row but can never see the one inserted here — exactly one
   *   row comes back either way, flagged with `inserted`.
   *
   * Only when `inserted` is true do streak, freezes, perfect-day bonus and
   * badges run (`GamificationService.afterCompletion`), inside the same
   * transaction.
   */
  async complete(
    userId: string,
    id: string,
    timeZone = 'UTC',
  ): Promise<HabitCompletionResponseDto> {
    const completionDate = todayDateOnly(timeZone);

    return this.prisma.$transaction(async (tx) => {
      const profile = await this.gamification.prepareCompletion(
        tx,
        userId,
        timeZone,
      );

      const rows = await tx.$queryRaw<
        (Omit<
          HabitCompletionResponseDto,
          'alreadyCompleted' | 'gamification'
        > & { inserted: boolean })[]
      >`
        with owned as (
          select id from habits where id = ${id}::uuid and user_id = ${userId}::uuid
        ),
        ins as (
          insert into habit_completions (id, habit_id, user_id, completion_date)
          select gen_random_uuid(), owned.id, ${userId}::uuid, ${completionDate}::date
            from owned
          on conflict (habit_id, completion_date) do nothing
          returning id, habit_id, user_id, completion_date, created_at
        )
        select id, habit_id as "habitId", user_id as "userId",
               completion_date as "completionDate", created_at as "createdAt",
               true as inserted
          from ins
        union all
        select hc.id, hc.habit_id, hc.user_id, hc.completion_date, hc.created_at,
               false
          from habit_completions hc
          join owned on owned.id = hc.habit_id
         where hc.completion_date = ${completionDate}::date
      `;
      if (rows.length === 0) throw new NotFoundException('Habit not found');

      const { inserted, ...completion } = rows[0];
      if (!inserted) {
        return { ...completion, alreadyCompleted: true, gamification: null };
      }

      const gamification = await this.gamification.afterCompletion(
        tx,
        userId,
        timeZone,
        profile,
      );
      return { ...completion, alreadyCompleted: false, gamification };
    }, GAMIFICATION_TX_OPTIONS);
  }

  /**
   * Pays out today's coin reward for a habit the caller has already completed.
   *
   * Order matters: ownership first (a wrong id must look like a 404, not leak
   * that the habit exists), then proof of completion, then the payout. Calling
   * it twice is safe — the second call reports `alreadyClaimed` with a 200.
   */
  async claimReward(
    userId: string,
    id: string,
    timeZone = 'UTC',
  ): Promise<ClaimRewardResponseDto> {
    // Ownership and proof-of-completion in one query rather than two: the
    // relation filter carries the completion check, so a wrong id and an
    // unfinished habit are still told apart without a second round trip.
    const habit = await this.prisma.habit.findFirst({
      where: { id, userId },
      select: {
        id: true,
        completions: {
          where: { completionDate: todayDateOnly(timeZone) },
          select: { id: true },
          take: 1,
        },
      },
    });
    if (!habit) throw new NotFoundException('Habit not found');
    if (habit.completions.length === 0) {
      throw new BadRequestException(
        'Ödülü alabilmek için önce alışkanlığı bugün tamamlamalısın',
      );
    }

    return this.coins.awardHabitReward(userId, id, timeZone);
  }

  /**
   * Removes today's completion. One statement, like `complete`.
   *
   * A plain `deleteMany` cannot tell "not your habit" (404) from "owned but
   * not completed today" (204, nothing to do), so ownership comes back from
   * the `owned` CTE. A data-modifying CTE always runs to completion, even
   * though the outer query never reads `deleted`.
   */
  async uncomplete(userId: string, id: string, timeZone = 'UTC') {
    const completionDate = todayDateOnly(timeZone);
    const [{ owned }] = await this.prisma.$queryRaw<{ owned: boolean }[]>`
      with owned as (
        select id from habits where id = ${id}::uuid and user_id = ${userId}::uuid
      ),
      deleted as (
        delete from habit_completions hc
         using owned
         where hc.habit_id = owned.id
           and hc.completion_date = ${completionDate}::date
        returning hc.id
      )
      select exists (select 1 from owned) as owned
    `;
    if (!owned) throw new NotFoundException('Habit not found');
  }

  /**
   * Current and longest streak of one habit, counted over the days it was due.
   *
   * Ownership is in the `where`, like `findOneOrThrow`: an unknown id and
   * someone else's habit are the same 404. No `isActive` filter — a paused
   * habit still has a history worth showing. The completions come back through
   * the relation select, so this is one Prisma call, as in `claimReward`.
   */
  async getStreak(
    userId: string,
    id: string,
    timeZone = 'UTC',
  ): Promise<HabitStreakResponseDto> {
    const today = todayDateOnly(timeZone);
    const from = addDays(today, -(STREAK_LOOKBACK_DAYS - 1));

    const habit = await this.prisma.habit.findFirst({
      where: { id, userId },
      select: {
        id: true,
        frequency: true,
        createdAt: true,
        completions: {
          where: { completionDate: { gte: from, lte: today } },
          select: { completionDate: true },
        },
      },
    });
    if (!habit) throw new NotFoundException('Habit not found');

    const completedOn = new Set(
      habit.completions.map(({ completionDate }) => toIsoDate(completionDate)),
    );
    const { current, longest } = computeHabitStreak({
      frequency: habit.frequency,
      bornOn: toLocalDateOnly(habit.createdAt, timeZone),
      completedOn,
      from,
      to: today,
    });

    // `YYYY-MM-DD` strings sort the same way as the dates they spell.
    let lastCompletedOn: string | null = null;
    for (const day of completedOn) {
      if (lastCompletedOn === null || day > lastCompletedOn) {
        lastCompletedOn = day;
      }
    }

    return {
      habitId: habit.id,
      currentStreak: current,
      longestStreak: longest,
      lastCompletedOn,
    };
  }

  async getTodayForUser(userId: string, timeZone = 'UTC') {
    const now = new Date();
    const applicableFrequencies =
      FREQUENCIES_BY_WEEKDAY[getLocalWeekday(now, timeZone)];
    const completionDate = toLocalDateOnly(now, timeZone);

    // A filtered `_count` compiles into the same SELECT (LEFT JOIN on a
    // grouped subquery); `include: { completions }` was a second query.
    // `userId` in the relation filter keeps that subquery on the
    // [userId, completionDate] index instead of every user's completions.
    const habits = await this.prisma.habit.findMany({
      where: {
        userId,
        isActive: true,
        frequency: { in: applicableFrequencies },
      },
      select: {
        id: true,
        title: true,
        description: true,
        frequency: true,
        reminderTime: true,
        isActive: true,
        createdAt: true,
        _count: {
          select: { completions: { where: { userId, completionDate } } },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return habits.map(({ _count, ...habit }) => ({
      ...habit,
      completedToday: _count.completions > 0,
    }));
  }
}
