import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { HabitFrequency } from '@prisma/client';
import { CoinsService } from '../coins/coins.service';
import { addDays, toIsoDate, toUtcDateOnly } from '../habits/habit-schedule';
import { PrismaService } from '../prisma/prisma.service';
import { MarkBadgesSeenDto } from './dto/badge.dto';
import { GamificationService, LockedProfile } from './gamification.service';

/** Wednesday afternoon, UTC. */
const NOW = new Date('2026-08-12T15:30:00.000Z');
const TODAY = toUtcDateOnly(NOW);
const USER_ID = '11111111-1111-4111-8111-111111111111';

function ago(amount: number): Date {
  return addDays(TODAY, -amount);
}

/** `groupBy` rows: one completion on each listed day (today = 0). */
function groups(...daysAgo: number[]) {
  return daysAgo.map((amount) => ({
    completionDate: ago(amount),
    _count: { _all: 1 },
  }));
}

interface CreateManyReturnArgs {
  data: { badgeId: string; seenAt: Date | null }[];
}

function makeDb() {
  return {
    $queryRaw: jest.fn(),
    profile: {
      update: jest.fn().mockResolvedValue({}),
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
    habit: { findMany: jest.fn(), count: jest.fn() },
    habitCompletion: {
      groupBy: jest.fn(),
      count: jest.fn(),
      findMany: jest.fn(),
    },
    streakFreezeUse: { findMany: jest.fn(), createMany: jest.fn() },
    coinTransaction: { count: jest.fn() },
    userBadge: {
      // Echoes what was requested: "all of them are new".
      createManyAndReturn: jest.fn((args: CreateManyReturnArgs) =>
        Promise.resolve(args.data.map((row) => ({ badgeId: row.badgeId }))),
      ),
      findMany: jest.fn(),
      updateMany: jest.fn(),
    },
  };
}

type Db = ReturnType<typeof makeDb>;

/** What `afterCompletion` reads: today's habit list, completions and freezes. */
function arrange(
  db: Db,
  options: {
    groupBy: ReturnType<typeof groups>;
    frozen?: number[];
    habits?: HabitFrequency[];
    due?: number;
    done?: number;
    completionCount?: number;
  },
) {
  db.habitCompletion.groupBy.mockResolvedValue(options.groupBy);
  db.streakFreezeUse.findMany.mockResolvedValue(
    (options.frozen ?? []).map((amount) => ({ date: ago(amount) })),
  );
  db.habit.findMany.mockResolvedValue(
    (options.habits ?? [HabitFrequency.daily]).map((frequency) => ({
      frequency,
      createdAt: ago(400),
    })),
  );
  db.habit.count.mockResolvedValue(options.due ?? 3);
  // First `habitCompletion.count` is the perfect-day check, the second the
  // lifetime total used for completions_N badges.
  db.habitCompletion.count
    .mockResolvedValueOnce(options.done ?? 1)
    .mockResolvedValueOnce(options.completionCount ?? 1);
}

function badgeIdsRequested(db: Db): string[] {
  const calls = db.userBadge.createManyAndReturn.mock.calls as [
    CreateManyReturnArgs,
  ][];
  return calls.flatMap(([args]) => args.data.map((row) => row.badgeId));
}

describe('GamificationService', () => {
  let service: GamificationService;
  let db: Db;
  const awardPerfectDayBonus = jest.fn();

  const profile = (overrides: Partial<LockedProfile> = {}): LockedProfile => ({
    streakFreezes: 0,
    longestStreak: 0,
    coinBalance: 100,
    ...overrides,
  });

  beforeEach(async () => {
    db = makeDb();
    awardPerfectDayBonus.mockReset().mockResolvedValue(false);

    const moduleRef = await Test.createTestingModule({
      providers: [
        GamificationService,
        { provide: PrismaService, useValue: db },
        { provide: CoinsService, useValue: { awardPerfectDayBonus } },
      ],
    }).compile();
    service = moduleRef.get(GamificationService);

    jest.useFakeTimers({ now: NOW });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('afterCompletion', () => {
    it('extends the streak and reports the previous value', async () => {
      // yesterday and two days ago done, today = this completion
      arrange(db, { groupBy: groups(0, 1, 2), due: 3, done: 1 });

      const result = await service.afterCompletion(
        db as never,
        USER_ID,
        'UTC',
        profile({ longestStreak: 2 }),
      );

      expect(result.streak).toEqual({
        previous: 2,
        current: 3,
        longest: 3,
        extendedToday: true,
        freezesConsumed: [],
        freezesHeld: 0,
      });
      expect(db.profile.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { longestStreak: 3 } }),
      );
    });

    it('does not extend again when another habit already counted today', async () => {
      arrange(db, {
        groupBy: [
          { completionDate: ago(0), _count: { _all: 2 } },
          ...groups(1, 2),
        ],
      });

      const result = await service.afterCompletion(
        db as never,
        USER_ID,
        'UTC',
        profile({ longestStreak: 3 }),
      );

      expect(result.streak.extendedToday).toBe(false);
      expect(result.streak.previous).toBe(3);
      expect(result.streak.current).toBe(3);
      // longest unchanged -> no cache write
      expect(db.profile.update).not.toHaveBeenCalled();
    });

    it('spends exactly the freezes that cover the gap, on return only', async () => {
      // done 2..4 days ago, missed yesterday, back today
      arrange(db, { groupBy: groups(0, 2, 3, 4) });
      db.$queryRaw.mockResolvedValue([{ streak_freezes: 0 }]);

      const result = await service.afterCompletion(
        db as never,
        USER_ID,
        'UTC',
        profile({ streakFreezes: 1 }),
      );

      expect(db.streakFreezeUse.createMany).toHaveBeenCalledWith({
        data: [{ userId: USER_ID, date: ago(1) }],
        skipDuplicates: true,
      });
      expect(result.streak).toMatchObject({
        previous: 3,
        current: 4,
        freezesConsumed: [toIsoDate(ago(1))],
        freezesHeld: 0,
      });
    });

    it('spends nothing when the gap is larger than the freezes held', async () => {
      arrange(db, { groupBy: groups(0, 4, 5) });

      const result = await service.afterCompletion(
        db as never,
        USER_ID,
        'UTC',
        profile({ streakFreezes: 1 }),
      );

      expect(db.$queryRaw).not.toHaveBeenCalled();
      expect(db.streakFreezeUse.createMany).not.toHaveBeenCalled();
      expect(result.streak).toMatchObject({
        previous: 0,
        current: 1,
        freezesConsumed: [],
        freezesHeld: 1,
      });
    });

    it('treats a lost freeze race (conditional update matches nothing) as a broken streak', async () => {
      arrange(db, { groupBy: groups(0, 2, 3) });
      db.$queryRaw.mockResolvedValue([]);

      const result = await service.afterCompletion(
        db as never,
        USER_ID,
        'UTC',
        profile({ streakFreezes: 1 }),
      );

      expect(db.streakFreezeUse.createMany).not.toHaveBeenCalled();
      expect(result.streak.freezesConsumed).toEqual([]);
      expect(result.streak.current).toBe(1);
    });

    it('does not spend freezes for a completion that is not the first of the day', async () => {
      arrange(db, {
        groupBy: [
          { completionDate: ago(0), _count: { _all: 2 } },
          ...groups(3),
        ],
      });

      await service.afterCompletion(
        db as never,
        USER_ID,
        'UTC',
        profile({ streakFreezes: 2 }),
      );

      expect(db.$queryRaw).not.toHaveBeenCalled();
    });

    it('pays the perfect-day bonus once the last due habit is done', async () => {
      arrange(db, { groupBy: groups(0), due: 2, done: 2 });
      awardPerfectDayBonus.mockResolvedValue(true);

      const result = await service.afterCompletion(
        db as never,
        USER_ID,
        'UTC',
        profile({ coinBalance: 90 }),
      );

      expect(awardPerfectDayBonus).toHaveBeenCalledWith(db, USER_ID, TODAY);
      expect(result.perfectDay).toEqual({
        achieved: true,
        bonusAwarded: true,
        bonus: 20,
      });
      expect(result.balance).toBe(110);
      expect(badgeIdsRequested(db)).toContain('first_perfect_day');
    });

    it('reports achieved but not awarded when the day’s bonus already exists', async () => {
      arrange(db, { groupBy: groups(0), due: 1, done: 1 });
      awardPerfectDayBonus.mockResolvedValue(false);

      const result = await service.afterCompletion(
        db as never,
        USER_ID,
        'UTC',
        profile({ coinBalance: 90 }),
      );

      expect(result.perfectDay).toMatchObject({
        achieved: true,
        bonusAwarded: false,
      });
      expect(result.balance).toBe(90);
    });

    it('is not a perfect day while a due habit is still open', async () => {
      arrange(db, { groupBy: groups(0), due: 3, done: 2 });

      const result = await service.afterCompletion(
        db as never,
        USER_ID,
        'UTC',
        profile(),
      );

      expect(awardPerfectDayBonus).not.toHaveBeenCalled();
      expect(result.perfectDay.achieved).toBe(false);
      expect(badgeIdsRequested(db)).not.toContain('first_perfect_day');
    });

    it('is not a perfect day when nothing is due', async () => {
      arrange(db, { groupBy: groups(0), due: 0, done: 0 });

      const result = await service.afterCompletion(
        db as never,
        USER_ID,
        'UTC',
        profile(),
      );

      expect(result.perfectDay.achieved).toBe(false);
    });

    it('returns only the badges that are new, with the highest streak milestone', async () => {
      arrange(db, {
        groupBy: groups(0, 1, 2, 3, 4, 5, 6),
        completionCount: 10,
      });

      const result = await service.afterCompletion(
        db as never,
        USER_ID,
        'UTC',
        profile({ longestStreak: 6 }),
      );

      expect(badgeIdsRequested(db)).toEqual(
        expect.arrayContaining([
          'first_completion',
          'completions_10',
          'streak_3',
          'streak_7',
        ]),
      );
      expect(result.milestone).toBe(7);
      expect(result.newBadges.map((badge) => badge.id)).toEqual(
        expect.arrayContaining(['streak_3', 'streak_7']),
      );
    });

    it('never re-awards: already held badges come back empty and milestone is null', async () => {
      arrange(db, { groupBy: groups(0, 1, 2, 3) });
      db.userBadge.createManyAndReturn.mockResolvedValue([]);

      const result = await service.afterCompletion(
        db as never,
        USER_ID,
        'UTC',
        profile({ longestStreak: 3 }),
      );

      expect(result.newBadges).toEqual([]);
      expect(result.milestone).toBeNull();
      const [args] = db.userBadge.createManyAndReturn.mock.calls[0] as [
        { skipDuplicates: boolean },
      ];
      expect(args.skipDuplicates).toBe(true);
    });
  });

  describe('ensureBackfilled', () => {
    it('does nothing when the backfill was already claimed (idempotent)', async () => {
      db.$queryRaw.mockResolvedValue([]);

      await expect(
        service.ensureBackfilled(db as never, USER_ID),
      ).resolves.toBe(false);

      expect(db.userBadge.createManyAndReturn).not.toHaveBeenCalled();
      expect(db.habit.findMany).not.toHaveBeenCalled();
    });

    it('writes history badges silently, caches the longest streak and pays no coins', async () => {
      db.$queryRaw.mockResolvedValue([{ longest_streak: 0 }]);
      db.habit.findMany.mockResolvedValue([
        {
          id: 'h1',
          frequency: HabitFrequency.daily,
          createdAt: ago(400),
          isActive: true,
        },
      ]);
      db.habitCompletion.count.mockResolvedValue(12);
      db.coinTransaction.count.mockResolvedValue(1);
      db.habitCompletion.findMany.mockResolvedValue(
        [0, 1, 2, 3, 4, 5, 6].map((amount) => ({
          habitId: 'h1',
          completionDate: ago(amount),
        })),
      );
      db.streakFreezeUse.findMany.mockResolvedValue([]);

      await expect(
        service.ensureBackfilled(db as never, USER_ID),
      ).resolves.toBe(true);

      const [args] = db.userBadge.createManyAndReturn.mock.calls[0];
      expect(args.data.map((row) => row.badgeId).sort()).toEqual(
        [
          'completions_10',
          'first_completion',
          'first_habit',
          'first_perfect_day',
          'first_purchase',
          'streak_3',
          'streak_7',
        ].sort(),
      );
      expect(args.data.every((row) => row.seenAt instanceof Date)).toBe(true);
      expect(db.profile.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { longestStreak: 7 } }),
      );
      expect(awardPerfectDayBonus).not.toHaveBeenCalled();
    });
  });

  describe('getStreak', () => {
    it('returns the contract shape', async () => {
      db.profile.findUnique
        .mockResolvedValueOnce({ gamificationBackfilledAt: new Date() })
        .mockResolvedValueOnce({ streakFreezes: 1, longestStreak: 12 });
      db.habitCompletion.groupBy.mockResolvedValue(groups(1, 2, 3, 4, 5, 6));
      db.streakFreezeUse.findMany.mockResolvedValue([{ date: ago(3) }]);
      db.habit.findMany.mockResolvedValue([
        { frequency: HabitFrequency.daily, createdAt: ago(400) },
      ]);

      await expect(service.getStreak(USER_ID, 'UTC')).resolves.toEqual({
        today: '2026-08-12',
        current: 6,
        longest: 12,
        completedToday: false,
        atRisk: true,
        broken: false,
        willConsumeFreezes: 0,
        freezes: { held: 1, max: 2, price: 200 },
        recentFreezeDates: [toIsoDate(ago(3))],
        nextMilestone: 7,
        lastCompletedOn: toIsoDate(ago(1)),
      });
    });

    it('runs the one-time backfill first when it has not run yet', async () => {
      const transaction = jest.fn((cb: (tx: Db) => Promise<unknown>) => cb(db));
      (db as unknown as { $transaction: jest.Mock }).$transaction = transaction;
      db.profile.findUnique
        .mockResolvedValueOnce({ gamificationBackfilledAt: null })
        .mockResolvedValueOnce({ streakFreezes: 0, longestStreak: 0 });
      db.$queryRaw.mockResolvedValue([]);
      db.habitCompletion.groupBy.mockResolvedValue([]);
      db.streakFreezeUse.findMany.mockResolvedValue([]);
      db.habit.findMany.mockResolvedValue([]);

      await service.getStreak(USER_ID, 'UTC');

      expect(transaction).toHaveBeenCalledTimes(1);
      expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    });

    it('404s for an unknown user', async () => {
      db.profile.findUnique.mockResolvedValue(null);
      await expect(service.getStreak(USER_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('getBadges', () => {
    it('lists the whole catalog in fixed order with earned state and hints', async () => {
      db.profile.findUnique.mockResolvedValue({
        gamificationBackfilledAt: new Date(),
      });
      const earnedAt = new Date('2026-08-10T10:00:00.000Z');
      db.userBadge.findMany.mockResolvedValue([
        { badgeId: 'first_habit', earnedAt, seenAt: earnedAt },
        { badgeId: 'streak_3', earnedAt, seenAt: null },
      ]);

      const result = await service.getBadges(USER_ID);

      expect(result.total).toBe(15);
      expect(result.earnedCount).toBe(2);
      expect(result.badges).toHaveLength(15);
      expect(result.badges[0]).toMatchObject({
        id: 'first_habit',
        earned: true,
        earnedAt: earnedAt.toISOString(),
        seen: true,
        hint: null,
      });
      const streak3 = result.badges.find((badge) => badge.id === 'streak_3');
      expect(streak3).toMatchObject({
        earned: true,
        seen: false,
        icon: 'flame',
      });
      const locked = result.badges.find((badge) => badge.id === 'streak_7');
      expect(locked).toMatchObject({
        earned: false,
        earnedAt: null,
        seen: false,
      });
      expect(locked?.hint).toEqual(expect.any(String));
    });
  });

  describe('markBadgesSeen', () => {
    it('only touches unseen rows of the caller', async () => {
      await service.markBadgesSeen(USER_ID, ['streak_3']);
      expect(db.userBadge.updateMany).toHaveBeenCalledWith({
        where: { userId: USER_ID, badgeId: { in: ['streak_3'] }, seenAt: null },
        data: { seenAt: expect.any(Date) as Date },
      });
    });
  });
});

describe('MarkBadgesSeenDto', () => {
  async function errorsFor(body: unknown) {
    return validate(plainToInstance(MarkBadgesSeenDto, body));
  }

  it('accepts 1..20 known ids', async () => {
    await expect(errorsFor({ badgeIds: ['streak_7'] })).resolves.toEqual([]);
  });

  it('rejects unknown ids, empty and oversized lists', async () => {
    expect(await errorsFor({ badgeIds: ['nope'] })).not.toEqual([]);
    expect(await errorsFor({ badgeIds: [] })).not.toEqual([]);
    expect(
      await errorsFor({ badgeIds: Array<string>(21).fill('streak_7') }),
    ).not.toEqual([]);
    expect(await errorsFor({})).not.toEqual([]);
  });
});
