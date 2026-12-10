import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AuthModule } from '../src/auth/auth.module';
import { CoinsModule } from '../src/coins/coins.module';
import { ApiExceptionFilter } from '../src/common/filters/api-exception.filter';
import { createValidationPipe } from '../src/common/pipes/validation.pipe';
import { envValidationSchema } from '../src/config/env.validation';
import { GamificationModule } from '../src/gamification/gamification.module';
import {
  addDays,
  toIsoDate,
  toLocalDateOnly,
} from '../src/habits/habit-schedule';
import { HabitsModule } from '../src/habits/habits.module';
import { PrismaModule } from '../src/prisma/prisma.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { ProgressModule } from '../src/progress/progress.module';
import { ShopModule } from '../src/shop/shop.module';

interface Badge {
  id: string;
}
interface Habit {
  id: string;
  newBadges: Badge[];
}
interface CompleteBody {
  id: string;
  alreadyCompleted: boolean;
  gamification: {
    streak: {
      previous: number;
      current: number;
      longest: number;
      extendedToday: boolean;
      freezesConsumed: string[];
      freezesHeld: number;
    };
    perfectDay: { achieved: boolean; bonusAwarded: boolean; bonus: number };
    milestone: number | null;
    newBadges: Badge[];
    balance: number;
  } | null;
}
interface StreakBody {
  current: number;
  longest: number;
  completedToday: boolean;
  freezes: { held: number; max: number; price: number };
  recentFreezeDates: string[];
  nextMilestone: number | null;
}
interface BadgesBody {
  earnedCount: number;
  total: number;
  badges: { id: string; earned: boolean; seen: boolean; hint: string | null }[];
}

const TZ = 'Europe/Istanbul';

describe('Gamification: streak, perfect day, freezes, badges (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const tag = randomUUID().slice(0, 8);
  const emails = [`gami-a-${tag}@example.com`, `gami-b-${tag}@example.com`];
  const password = 'StrongPassword123!';

  async function register(email: string) {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password, name: 'Gami Tester' })
      .expect(201);
    const body = res.body as { accessToken: string; user: { id: string } };
    return { token: body.accessToken, userId: body.user.id };
  }

  const auth = (token: string) => ({
    Authorization: `Bearer ${token}`,
    'X-Timezone': TZ,
  });

  async function createHabit(token: string, title: string) {
    const res = await request(app.getHttpServer())
      .post('/api/habits')
      .set(auth(token))
      .send({ title })
      .expect(201);
    return res.body as Habit;
  }

  async function complete(token: string, habitId: string) {
    const res = await request(app.getHttpServer())
      .post(`/api/habits/${habitId}/complete`)
      .set(auth(token))
      .expect(201);
    return res.body as CompleteBody;
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          validationSchema: envValidationSchema,
          isGlobal: true,
        }),
        PrismaModule,
        AuthModule,
        HabitsModule,
        CoinsModule,
        ShopModule,
        ProgressModule,
        GamificationModule,
      ],
      providers: [{ provide: APP_FILTER, useClass: ApiExceptionFilter }],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(createValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.profile.deleteMany({ where: { email: { in: emails } } });
    }
    if (app) await app.close();
  });

  it('first day: streak 1, one bonus per day, badges once, repeat and undo/redo are safe', async () => {
    const { token } = await register(emails[0]);

    const first = await createHabit(token, 'Walk');
    expect(first.newBadges.map((b) => b.id)).toEqual(['first_habit']);
    const second = await createHabit(token, 'Read');
    expect(second.newBadges).toEqual([]);

    const done1 = await complete(token, first.id);
    expect(done1.alreadyCompleted).toBe(false);
    expect(done1.gamification?.streak).toMatchObject({
      previous: 0,
      current: 1,
      extendedToday: true,
    });
    expect(done1.gamification?.perfectDay.achieved).toBe(false);
    expect(done1.gamification?.newBadges.map((b) => b.id)).toEqual([
      'first_completion',
    ]);

    const done2 = await complete(token, second.id);
    expect(done2.gamification?.streak).toMatchObject({
      current: 1,
      extendedToday: false,
    });
    expect(done2.gamification?.perfectDay).toEqual({
      achieved: true,
      bonusAwarded: true,
      bonus: 20,
    });
    expect(done2.gamification?.balance).toBe(20);
    expect(done2.gamification?.newBadges.map((b) => b.id)).toEqual([
      'first_perfect_day',
    ]);

    // Repeat: no side effects.
    const repeat = await complete(token, second.id);
    expect(repeat.alreadyCompleted).toBe(true);
    expect(repeat.gamification).toBeNull();

    // Undo and redo: no second bonus, no repeated badge.
    await request(app.getHttpServer())
      .delete(`/api/habits/${second.id}/complete`)
      .set(auth(token))
      .expect(204);
    const redo = await complete(token, second.id);
    expect(redo.gamification?.perfectDay).toMatchObject({
      achieved: true,
      bonusAwarded: false,
    });
    expect(redo.gamification?.newBadges).toEqual([]);
    expect(redo.gamification?.balance).toBe(20);

    const coins = await request(app.getHttpServer())
      .get('/api/coins')
      .set(auth(token))
      .expect(200);
    expect(coins.body).toMatchObject({ balance: 20, perfectDayBonus: 20 });

    const streak = (
      await request(app.getHttpServer())
        .get('/api/gamification/streak')
        .set(auth(token))
        .expect(200)
    ).body as StreakBody;
    expect(streak).toMatchObject({
      current: 1,
      longest: 1,
      completedToday: true,
      nextMilestone: 3,
      freezes: { held: 0, max: 2, price: 200 },
    });

    const badges = (
      await request(app.getHttpServer())
        .get('/api/gamification/badges')
        .set(auth(token))
        .expect(200)
    ).body as BadgesBody;
    expect(badges.total).toBe(15);
    expect(badges.earnedCount).toBe(3);
    const earned = badges.badges.filter((b) => b.earned);
    expect(earned.map((b) => b.id)).toEqual([
      'first_habit',
      'first_completion',
      'first_perfect_day',
    ]);
    expect(earned.every((b) => !b.seen)).toBe(true);
    expect(badges.badges.find((b) => b.id === 'streak_7')?.hint).toEqual(
      expect.any(String),
    );

    await request(app.getHttpServer())
      .post('/api/gamification/badges/seen')
      .set(auth(token))
      .send({ badgeIds: ['first_habit'] })
      .expect(204);
    await request(app.getHttpServer())
      .post('/api/gamification/badges/seen')
      .set(auth(token))
      .send({ badgeIds: ['not_a_badge'] })
      .expect(400);

    const after = (
      await request(app.getHttpServer())
        .get('/api/gamification/badges')
        .set(auth(token))
        .expect(200)
    ).body as BadgesBody;
    expect(after.badges.find((b) => b.id === 'first_habit')?.seen).toBe(true);
    expect(after.badges.find((b) => b.id === 'first_completion')?.seen).toBe(
      false,
    );
  });

  it('shop: freezes cost 200, max 2, third purchase is 409 FREEZE_LIMIT_REACHED', async () => {
    const { token, userId } = await register(emails[1]);

    // Short of coins -> 400, nothing taken.
    await request(app.getHttpServer())
      .post('/api/shop/items/streak_freeze/purchase')
      .set(auth(token))
      .expect(400);

    // The API cannot earn 600 coins in one day; top up the test user directly.
    await prisma.profile.update({
      where: { id: userId },
      data: { coinBalance: 600 },
    });

    const buy = () =>
      request(app.getHttpServer())
        .post('/api/shop/items/streak_freeze/purchase')
        .set(auth(token));

    const one = await buy().expect(200);
    expect(one.body).toMatchObject({
      balance: 400,
      streakFreezes: { held: 1, max: 2 },
    });
    expect(
      (one.body as { newBadges: Badge[] }).newBadges.map((b) => b.id),
    ).toEqual(['first_purchase']);
    const two = await buy().expect(200);
    expect(two.body).toMatchObject({ balance: 200 });
    expect((two.body as { newBadges: Badge[] }).newBadges).toEqual([]);

    const third = await buy().expect(409);
    expect(third.body).toMatchObject({
      statusCode: 409,
      code: 'FREEZE_LIMIT_REACHED',
    });

    const items = await request(app.getHttpServer())
      .get('/api/shop/items')
      .set(auth(token))
      .expect(200);
    const body = items.body as {
      balance: number;
      items: {
        id: string;
        consumable: boolean;
        quantity: number | null;
        maxQuantity: number | null;
        owned: boolean;
      }[];
    };
    expect(body.balance).toBe(200);
    expect(body.items.find((i) => i.id === 'streak_freeze')).toMatchObject({
      consumable: true,
      quantity: 2,
      maxQuantity: 2,
      owned: false,
    });
    expect(body.items.find((i) => i.id === 'bow')).toMatchObject({
      consumable: false,
      quantity: null,
      maxQuantity: null,
    });

    // A freeze is not wearable.
    await request(app.getHttpServer())
      .put('/api/shop/equipped')
      .set(auth(token))
      .send({ itemId: 'streak_freeze' })
      .expect(400);

    // A held freeze bridges one missed day when the user comes back.
    const today = toLocalDateOnly(new Date(), TZ);
    const habit = await prisma.habit.create({
      data: {
        userId,
        title: 'Old habit',
        createdAt: addDays(today, -20),
      },
    });
    await prisma.habitCompletion.createMany({
      data: [-4, -3, -2].map((offset) => ({
        habitId: habit.id,
        userId,
        completionDate: addDays(today, offset),
      })),
    });

    const before = (
      await request(app.getHttpServer())
        .get('/api/gamification/streak')
        .set(auth(token))
        .expect(200)
    ).body as StreakBody;
    expect(before.current).toBe(3); // alive thanks to the freeze in hand

    const back = await complete(token, habit.id);
    expect(back.gamification?.streak).toEqual({
      previous: 3,
      current: 4,
      longest: 4,
      extendedToday: true,
      freezesConsumed: [toIsoDate(addDays(today, -1))],
      freezesHeld: 1,
    });

    const afterStreak = (
      await request(app.getHttpServer())
        .get('/api/gamification/streak')
        .set(auth(token))
        .expect(200)
    ).body as StreakBody;
    expect(afterStreak).toMatchObject({
      current: 4,
      freezes: { held: 1 },
      recentFreezeDates: [toIsoDate(addDays(today, -1))],
    });

    // Account export carries the new data.
    const exported = (
      await request(app.getHttpServer())
        .get('/api/auth/me/export')
        .set(auth(token))
        .expect(200)
    ).body as {
      badges: { badgeId: string }[];
      streakFreezeUses: { date: string }[];
      profile: { streakFreezes: number };
    };
    expect(exported.badges.map((b) => b.badgeId)).toContain('first_purchase');
    expect(exported.streakFreezeUses).toHaveLength(1);
    expect(exported.profile.streakFreezes).toBe(1);
  });
});
