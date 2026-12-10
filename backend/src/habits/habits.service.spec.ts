import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { HabitFrequency } from '@prisma/client';
import { CoinsService } from '../coins/coins.service';
import { GamificationService } from '../gamification/gamification.service';
import { PrismaService } from '../prisma/prisma.service';
import { addDays, toUtcDateOnly } from './habit-schedule';
import { HabitsService } from './habits.service';

/** Wednesday afternoon, UTC. "Today" is 2026-08-12. */
const NOW = new Date('2026-08-12T15:30:00.000Z');
const TODAY = toUtcDateOnly(NOW);

const USER_ID = '11111111-1111-4111-8111-111111111111';
const HABIT_ID = '22222222-2222-4222-8222-222222222222';

/** What `getStreak` selects from Prisma. */
interface HabitRow {
  id: string;
  frequency: HabitFrequency;
  createdAt: Date;
  completions: { completionDate: Date }[];
}

/** The parts of the `findFirst` argument these tests look at. */
interface FindFirstArgs {
  where: Record<string, unknown>;
  select: {
    completions: { where: { completionDate: { gte: Date; lte: Date } } };
  };
}

/** UTC midnight of a `YYYY-MM-DD` day — how Prisma returns a `@db.Date`. */
function day(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

function daysAgo(amount: number): Date {
  return addDays(TODAY, -amount);
}

/** `daysAgo(from)` … `daysAgo(to)`, both inclusive. */
function daysAgoRange(from: number, to: number): Date[] {
  const days: Date[] = [];
  for (let amount = from; amount <= to; amount += 1) days.push(daysAgo(amount));
  return days;
}

function habitRow(
  createdAt: Date,
  completedOn: Date[],
  frequency: HabitFrequency = HabitFrequency.daily,
): HabitRow {
  return {
    id: HABIT_ID,
    frequency,
    createdAt,
    completions: completedOn.map((completionDate) => ({ completionDate })),
  };
}

describe('HabitsService.getStreak', () => {
  let service: HabitsService;
  const findFirst = jest.fn<Promise<HabitRow | null>, [FindFirstArgs]>();

  beforeEach(async () => {
    findFirst.mockReset();

    const moduleRef = await Test.createTestingModule({
      providers: [
        HabitsService,
        { provide: PrismaService, useValue: { habit: { findFirst } } },
        { provide: CoinsService, useValue: {} },
        { provide: GamificationService, useValue: {} },
      ],
    }).compile();
    service = moduleRef.get(HabitsService);

    jest.useFakeTimers({ now: NOW });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('runs on a Wednesday (the weekday cases below rely on it)', () => {
    expect(TODAY.getUTCDay()).toBe(3);
  });

  it('returns zeros and null for a habit with no completions', async () => {
    findFirst.mockResolvedValue(habitRow(daysAgo(30), []));

    await expect(service.getStreak(USER_ID, HABIT_ID)).resolves.toEqual({
      habitId: HABIT_ID,
      currentStreak: 0,
      longestStreak: 0,
      lastCompletedOn: null,
    });
  });

  it('counts an unbroken daily streak up to and including today', async () => {
    findFirst.mockResolvedValue(habitRow(daysAgo(9), daysAgoRange(0, 9)));

    await expect(service.getStreak(USER_ID, HABIT_ID)).resolves.toEqual({
      habitId: HABIT_ID,
      currentStreak: 10,
      longestStreak: 10,
      lastCompletedOn: '2026-08-12',
    });
  });

  it('breaks the streak on a missed day in the middle', async () => {
    // Done 10…4 days ago (7 days), missed 3 days ago, done 2…0 days ago (3 days).
    findFirst.mockResolvedValue(
      habitRow(daysAgo(10), [...daysAgoRange(4, 10), ...daysAgoRange(0, 2)]),
    );

    const result = await service.getStreak(USER_ID, HABIT_ID);

    expect(result.currentStreak).toBe(3);
    expect(result.longestStreak).toBe(7);
  });

  describe('today is due but not completed yet', () => {
    it('does not reset the streak, it counts back from yesterday', async () => {
      findFirst.mockResolvedValue(habitRow(daysAgo(5), daysAgoRange(1, 5)));

      await expect(service.getStreak(USER_ID, HABIT_ID)).resolves.toEqual({
        habitId: HABIT_ID,
        currentStreak: 5,
        longestStreak: 5,
        lastCompletedOn: '2026-08-11',
      });
    });

    it('still stops at a miss yesterday', async () => {
      // Done 5…3 days ago, nothing since.
      findFirst.mockResolvedValue(habitRow(daysAgo(5), daysAgoRange(3, 5)));

      const result = await service.getStreak(USER_ID, HABIT_ID);

      expect(result.currentStreak).toBe(0);
      expect(result.longestStreak).toBe(3);
    });

    it('is 0, not a miss, for a habit created today', async () => {
      findFirst.mockResolvedValue(habitRow(NOW, []));

      const result = await service.getStreak(USER_ID, HABIT_ID);

      expect(result.currentStreak).toBe(0);
      expect(result.longestStreak).toBe(0);
    });
  });

  describe('weekdays habit', () => {
    // Mon 08-03 … Fri 08-07, weekend 08-08/09 left alone, Mon 08-10 … Wed 08-12.
    const everyWeekday = [
      ...['03', '04', '05', '06', '07'].map((d) => day(`2026-08-${d}`)),
      ...['10', '11', '12'].map((d) => day(`2026-08-${d}`)),
    ];

    it('is not broken by an undone weekend', async () => {
      findFirst.mockResolvedValue(
        habitRow(day('2026-08-03'), everyWeekday, HabitFrequency.weekdays),
      );

      const result = await service.getStreak(USER_ID, HABIT_ID);

      expect(result.currentStreak).toBe(8);
      expect(result.longestStreak).toBe(8);
    });

    it('is not extended by a weekend completion', async () => {
      findFirst.mockResolvedValue(
        habitRow(
          day('2026-08-03'),
          [...everyWeekday, day('2026-08-08'), day('2026-08-09')],
          HabitFrequency.weekdays,
        ),
      );

      const result = await service.getStreak(USER_ID, HABIT_ID);

      expect(result.currentStreak).toBe(8);
      expect(result.longestStreak).toBe(8);
    });

    it('is broken by a missed weekday', async () => {
      const withoutFriday = everyWeekday.filter(
        (d) => d.getTime() !== day('2026-08-07').getTime(),
      );
      findFirst.mockResolvedValue(
        habitRow(day('2026-08-03'), withoutFriday, HabitFrequency.weekdays),
      );

      const result = await service.getStreak(USER_ID, HABIT_ID);

      expect(result.currentStreak).toBe(3);
      expect(result.longestStreak).toBe(4);
    });
  });

  describe('weekends habit', () => {
    // Created Mon 07-20. Weekends since: 07-25/26, 08-01/02, 08-08/09. Today (Wed) is not due.
    const createdAt = day('2026-07-20');

    it('counts only Saturdays and Sundays, back from the last weekend', async () => {
      // Sun 07-26 missed.
      findFirst.mockResolvedValue(
        habitRow(
          createdAt,
          ['07-25', '08-01', '08-02', '08-08', '08-09'].map((d) =>
            day(`2026-${d}`),
          ),
          HabitFrequency.weekends,
        ),
      );

      await expect(service.getStreak(USER_ID, HABIT_ID)).resolves.toEqual({
        habitId: HABIT_ID,
        currentStreak: 4,
        longestStreak: 4,
        lastCompletedOn: '2026-08-09',
      });
    });

    it('is broken by a missed weekend day even though today is not due', async () => {
      // Sat 08-08 missed. Only an unfinished *today* is forgiven, not the last due day.
      findFirst.mockResolvedValue(
        habitRow(
          createdAt,
          ['07-25', '07-26', '08-01', '08-02', '08-09'].map((d) =>
            day(`2026-${d}`),
          ),
          HabitFrequency.weekends,
        ),
      );

      const result = await service.getStreak(USER_ID, HABIT_ID);

      expect(result.currentStreak).toBe(1);
      expect(result.longestStreak).toBe(4);
    });
  });

  describe('creation day', () => {
    it('does not count days before the habit was created', async () => {
      // Completions dated before creation must not lengthen the streak.
      findFirst.mockResolvedValue(
        habitRow(new Date('2026-08-10T08:00:00.000Z'), daysAgoRange(0, 5)),
      );

      const result = await service.getStreak(USER_ID, HABIT_ID);

      expect(result.currentStreak).toBe(3);
      expect(result.longestStreak).toBe(3);
    });

    it('counts the creation day itself, even when created late in the UTC day', async () => {
      findFirst.mockResolvedValue(
        habitRow(new Date('2026-08-09T23:45:00.000Z'), daysAgoRange(0, 3)),
      );

      const result = await service.getStreak(USER_ID, HABIT_ID);

      expect(result.currentStreak).toBe(4);
      expect(result.longestStreak).toBe(4);
    });
  });

  describe('365-day lookback', () => {
    it('asks Prisma only for the last 365 days, today included', async () => {
      findFirst.mockResolvedValue(habitRow(daysAgo(30), []));

      await service.getStreak(USER_ID, HABIT_ID);

      const [args] = findFirst.mock.calls[0];
      expect(args.select.completions.where.completionDate).toEqual({
        gte: day('2025-08-13'),
        lte: day('2026-08-12'),
      });
    });

    it('caps both streaks at 365 days', async () => {
      // Even if older rows came back, nothing before the window counts.
      findFirst.mockResolvedValue(habitRow(daysAgo(500), daysAgoRange(0, 399)));

      await expect(service.getStreak(USER_ID, HABIT_ID)).resolves.toEqual({
        habitId: HABIT_ID,
        currentStreak: 365,
        longestStreak: 365,
        lastCompletedOn: '2026-08-12',
      });
    });
  });

  describe('ownership', () => {
    it('looks the habit up by id and the caller, without an isActive filter', async () => {
      findFirst.mockResolvedValue(habitRow(daysAgo(30), []));

      await service.getStreak(USER_ID, HABIT_ID);

      const [args] = findFirst.mock.calls[0];
      expect(args.where).toEqual({ id: HABIT_ID, userId: USER_ID });
    });

    it('throws the same 404 as the other routes for someone else’s habit', async () => {
      findFirst.mockResolvedValue(null);

      await expect(service.getStreak(USER_ID, HABIT_ID)).rejects.toThrow(
        new NotFoundException('Habit not found'),
      );
    });
  });
});

describe('HabitsService.update', () => {
  let service: HabitsService;
  const update = jest.fn();

  beforeEach(async () => {
    update.mockReset();

    const moduleRef = await Test.createTestingModule({
      providers: [
        HabitsService,
        { provide: PrismaService, useValue: { habit: { update } } },
        { provide: CoinsService, useValue: {} },
        { provide: GamificationService, useValue: {} },
      ],
    }).compile();
    service = moduleRef.get(HabitsService);
  });

  it('updates isActive and clears reminderTime and description when null is sent', async () => {
    update.mockResolvedValue({ id: HABIT_ID, isActive: false });

    await service.update(USER_ID, HABIT_ID, {
      isActive: false,
      description: null,
      reminderTime: null,
    });

    expect(update).toHaveBeenCalledWith({
      where: { id: HABIT_ID, userId: USER_ID },
      data: {
        title: undefined,
        description: null,
        frequency: undefined,
        reminderTime: null,
        isActive: false,
      },
    });
  });

  it('leaves reminderTime and description untouched when omitted', async () => {
    update.mockResolvedValue({ id: HABIT_ID, title: 'Updated' });

    await service.update(USER_ID, HABIT_ID, { title: 'Updated' });

    expect(update).toHaveBeenCalledWith({
      where: { id: HABIT_ID, userId: USER_ID },
      data: {
        title: 'Updated',
        description: undefined,
        frequency: undefined,
        reminderTime: undefined,
        isActive: undefined,
      },
    });
  });
});

describe('HabitsService.complete / create', () => {
  let service: HabitsService;
  const tx = { $queryRaw: jest.fn(), habit: { create: jest.fn() } };
  const prisma = {
    $transaction: jest.fn((callback: (client: typeof tx) => Promise<unknown>) =>
      callback(tx),
    ),
  };
  const gamification = {
    prepareCompletion: jest.fn(),
    afterCompletion: jest.fn(),
    ensureBackfilled: jest.fn(),
    awardBadges: jest.fn(),
  };

  const lockedProfile = { streakFreezes: 0, longestStreak: 0, coinBalance: 0 };
  const completionRow = {
    id: 'c-1',
    habitId: HABIT_ID,
    userId: USER_ID,
    completionDate: TODAY,
    createdAt: NOW,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    gamification.prepareCompletion.mockResolvedValue(lockedProfile);

    const moduleRef = await Test.createTestingModule({
      providers: [
        HabitsService,
        { provide: PrismaService, useValue: prisma },
        { provide: CoinsService, useValue: {} },
        { provide: GamificationService, useValue: gamification },
      ],
    }).compile();
    service = moduleRef.get(HabitsService);

    jest.useFakeTimers({ now: NOW });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('runs gamification for a newly inserted completion and keeps the row fields', async () => {
    const summary = { streak: { current: 1 } };
    tx.$queryRaw.mockResolvedValue([{ ...completionRow, inserted: true }]);
    gamification.afterCompletion.mockResolvedValue(summary);

    const result = await service.complete(USER_ID, HABIT_ID, 'UTC');

    expect(result).toEqual({
      ...completionRow,
      alreadyCompleted: false,
      gamification: summary,
    });
    expect(result).not.toHaveProperty('inserted');
    expect(gamification.afterCompletion).toHaveBeenCalledWith(
      tx,
      USER_ID,
      'UTC',
      lockedProfile,
    );
    // lock + backfill must precede the insert
    expect(
      gamification.prepareCompletion.mock.invocationCallOrder[0],
    ).toBeLessThan(tx.$queryRaw.mock.invocationCallOrder[0]);
  });

  it('is a side-effect-free no-op for a repeated completion', async () => {
    tx.$queryRaw.mockResolvedValue([{ ...completionRow, inserted: false }]);

    const result = await service.complete(USER_ID, HABIT_ID, 'UTC');

    expect(result).toEqual({
      ...completionRow,
      alreadyCompleted: true,
      gamification: null,
    });
    expect(gamification.afterCompletion).not.toHaveBeenCalled();
  });

  it('throws 404 (and rolls back) when the habit is not the caller’s', async () => {
    tx.$queryRaw.mockResolvedValue([]);

    await expect(
      service.complete(USER_ID, HABIT_ID, 'UTC'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(gamification.afterCompletion).not.toHaveBeenCalled();
  });

  it('create backfills first, then adds the habit and returns newBadges', async () => {
    const badge = { id: 'first_habit', name: 'İlk Adım' };
    tx.habit.create.mockResolvedValue({ id: HABIT_ID, title: 'Walk' });
    gamification.awardBadges.mockResolvedValue([badge]);

    const result = await service.create(
      USER_ID,
      { title: 'Walk', frequency: HabitFrequency.daily },
      'UTC',
    );

    expect(result).toEqual({ id: HABIT_ID, title: 'Walk', newBadges: [badge] });
    expect(gamification.awardBadges).toHaveBeenCalledWith(tx, USER_ID, [
      'first_habit',
    ]);
    expect(
      gamification.ensureBackfilled.mock.invocationCallOrder[0],
    ).toBeLessThan(tx.habit.create.mock.invocationCallOrder[0]);
  });

  it('createMany keeps returning the plain array of rows', async () => {
    tx.habit.create
      .mockResolvedValueOnce({ id: 'a' })
      .mockResolvedValueOnce({ id: 'b' });
    gamification.awardBadges.mockResolvedValue([]);

    const result = await service.createMany(
      USER_ID,
      [{ title: 'A' }, { title: 'B' }],
      tx as never,
    );

    expect(result).toEqual([{ id: 'a' }, { id: 'b' }]);
    expect(gamification.awardBadges).toHaveBeenCalledWith(tx, USER_ID, [
      'first_habit',
    ]);
  });
});
