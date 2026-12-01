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
import { HealthController } from '../src/common/health/health.controller';
import { createValidationPipe } from '../src/common/pipes/validation.pipe';
import { envValidationSchema } from '../src/config/env.validation';
import { HabitsModule } from '../src/habits/habits.module';
import { MailService } from '../src/mail/mail.service';
import { PrismaModule } from '../src/prisma/prisma.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { ProgressModule } from '../src/progress/progress.module';
import { ShopModule } from '../src/shop/shop.module';

interface AuthBody {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: {
    id: string;
    email: string;
    name: string | null;
    createdAt: string;
  };
}

describe('Account Management & Timezone (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const uniqueTag = randomUUID().slice(0, 8);
  const emailA = `acct-a-${uniqueTag}@example.com`;
  const emailB = `acct-b-${uniqueTag}@example.com`;
  const emailTz = `acct-tz-${uniqueTag}@example.com`;
  const initialPassword = 'StrongPassword123!';
  const changedPassword = 'ChangedPassword456!';
  const resetPassword = 'ResetPassword789!';

  const capturedCodes = new Map<string, string>();
  const fakeMailService = {
    isConfigured: () => true,
    sendPasswordResetCode: (to: string, code: string) => {
      capturedCodes.set(to, code);
      return Promise.resolve();
    },
  };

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
      ],
      controllers: [HealthController],
      providers: [{ provide: APP_FILTER, useClass: ApiExceptionFilter }],
    })
      .overrideProvider(MailService)
      .useValue(fakeMailService)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(createValidationPipe());
    await app.init();

    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    jest.useRealTimers();
    if (prisma) {
      await prisma.profile.deleteMany({
        where: { email: { in: [emailA, emailB, emailTz] } },
      });
    }
    if (app) {
      await app.close();
    }
  });

  it('PATCH /api/auth/me updates displayName and GET /api/auth/me reflects it', async () => {
    const regRes = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: emailA, password: initialPassword, name: 'Initial Name' })
      .expect(201);

    const token = (regRes.body as AuthBody).accessToken;

    const patchRes = await request(app.getHttpServer())
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ displayName: '  Updated Name  ' })
      .expect(200);

    expect(patchRes.body).toMatchObject({
      email: emailA,
      name: 'Updated Name',
    });

    const meRes = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(meRes.body).toMatchObject({
      email: emailA,
      name: 'Updated Name',
    });
  });

  it('GET /api/auth/me/export returns habits and omits passwordHash, refresh tokens, and reset codes', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: emailA, password: initialPassword })
      .expect(200);
    const token = (loginRes.body as AuthBody).accessToken;

    await request(app.getHttpServer())
      .post('/api/habits')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Exported Habit', frequency: 'daily' })
      .expect(201);

    const exportRes = await request(app.getHttpServer())
      .get('/api/auth/me/export')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const bodyText = JSON.stringify(exportRes.body);
    expect(bodyText).toContain('Exported Habit');
    expect(bodyText).not.toContain('passwordHash');
    expect(bodyText).not.toContain('tokenHash');
    expect(bodyText).not.toContain('codeHash');
    expect(exportRes.body).toMatchObject({
      exportedAt: expect.any(String) as string,
      profile: { email: emailA },
      habits: expect.any(Array) as unknown[],
      completions: expect.any(Array) as unknown[],
      coinTransactions: expect.any(Array) as unknown[],
      purchases: expect.any(Array) as unknown[],
      aiRecommendations: expect.any(Array) as unknown[],
    });
  });

  it('POST /api/auth/change-password revokes old tokens and invalidates old password', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: emailA, password: initialPassword })
      .expect(200);
    const oldTokens = loginRes.body as AuthBody;

    await request(app.getHttpServer())
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${oldTokens.accessToken}`)
      .send({
        currentPassword: 'WrongPassword!',
        newPassword: changedPassword,
      })
      .expect(401);

    const changeRes = await request(app.getHttpServer())
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${oldTokens.accessToken}`)
      .send({
        currentPassword: initialPassword,
        newPassword: changedPassword,
      })
      .expect(200);

    const newTokens = changeRes.body as AuthBody;
    expect(newTokens.accessToken).toBeTruthy();
    expect(newTokens.refreshToken).not.toBe(oldTokens.refreshToken);

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: emailA, password: initialPassword })
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: emailA, password: changedPassword })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: oldTokens.refreshToken })
      .expect(401);
  });

  it('POST /api/auth/forgot-password and reset-password allow login with new password, and lock out after 5 wrong attempts', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: emailB, password: initialPassword, name: 'Reset User' })
      .expect(201);

    // Unknown email still returns 202 { sent: true }
    const unknownRes = await request(app.getHttpServer())
      .post('/api/auth/forgot-password')
      .send({ email: `nobody-${uniqueTag}@example.com` })
      .expect(202);
    expect(unknownRes.body).toEqual({ sent: true });

    // Existing email captures reset code via MailService
    const forgotRes = await request(app.getHttpServer())
      .post('/api/auth/forgot-password')
      .send({ email: emailB })
      .expect(202);
    expect(forgotRes.body).toEqual({ sent: true });

    const code = capturedCodes.get(emailB);
    expect(code).toMatch(/^\d{6}$/);

    // Reset with valid code
    await request(app.getHttpServer())
      .post('/api/auth/reset-password')
      .send({ email: emailB, code, newPassword: resetPassword })
      .expect(204);

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: emailB, password: resetPassword })
      .expect(200);

    // Bypass 60s cooldown in DB to test 5 wrong attempts lockout on a fresh code
    await prisma.passwordResetCode.updateMany({
      where: { user: { email: emailB } },
      data: { createdAt: new Date(Date.now() - 120_000) },
    });
    capturedCodes.delete(emailB);

    await request(app.getHttpServer())
      .post('/api/auth/forgot-password')
      .send({ email: emailB })
      .expect(202);

    const secondCode = capturedCodes.get(emailB);
    expect(secondCode).toMatch(/^\d{6}$/);
    const wrongCode = secondCode === '000000' ? '111111' : '000000';

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const badRes = await request(app.getHttpServer())
        .post('/api/auth/reset-password')
        .send({ email: emailB, code: wrongCode, newPassword: initialPassword })
        .expect(400);
      expect(badRes.body).toMatchObject({ code: 'INVALID_RESET_CODE' });
    }

    // Even the right code is now rejected with 400 INVALID_RESET_CODE
    const lockedRes = await request(app.getHttpServer())
      .post('/api/auth/reset-password')
      .send({ email: emailB, code: secondCode, newPassword: initialPassword })
      .expect(400);
    expect(lockedRes.body).toMatchObject({ code: 'INVALID_RESET_CODE' });
  });

  it('DELETE /api/auth/me deletes profile and invalidates both login and existing access token', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: emailA, password: changedPassword })
      .expect(200);
    const token = (loginRes.body as AuthBody).accessToken;

    await request(app.getHttpServer())
      .delete('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: 'WrongPassword!' })
      .expect(401);

    await request(app.getHttpServer())
      .delete('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: changedPassword })
      .expect(204);

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: emailA, password: changedPassword })
      .expect(401);

    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
  });

  it('uses X-Timezone for GET /api/habits/today across UTC midnight', async () => {
    // 2026-12-04 22:30 UTC is Friday in UTC (weekday 5) but Saturday 2026-12-05 in Europe/Istanbul (weekday 6)
    jest.useFakeTimers({
      now: new Date('2026-12-04T22:30:00.000Z'),
      doNotFake: [
        'hrtime',
        'nextTick',
        'performance',
        'queueMicrotask',
        'requestAnimationFrame',
        'cancelAnimationFrame',
        'requestIdleCallback',
        'cancelIdleCallback',
        'setImmediate',
        'clearImmediate',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
      ],
    });

    try {
      const regRes = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ email: emailTz, password: initialPassword, name: 'TZ User' })
        .expect(201);
      const token = (regRes.body as AuthBody).accessToken;

      await request(app.getHttpServer())
        .post('/api/habits')
        .set('Authorization', `Bearer ${token}`)
        .send({ title: 'Weekday Habit', frequency: 'weekdays' })
        .expect(201);

      await request(app.getHttpServer())
        .post('/api/habits')
        .set('Authorization', `Bearer ${token}`)
        .send({ title: 'Weekend Habit', frequency: 'weekends' })
        .expect(201);

      const utcRes = await request(app.getHttpServer())
        .get('/api/habits/today')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      const utcTitles = (utcRes.body as Array<{ title: string }>).map(
        (h) => h.title,
      );
      expect(utcTitles).toEqual(['Weekday Habit']);

      const istRes = await request(app.getHttpServer())
        .get('/api/habits/today')
        .set('Authorization', `Bearer ${token}`)
        .set('X-Timezone', 'Europe/Istanbul')
        .expect(200);
      const istTitles = (istRes.body as Array<{ title: string }>).map(
        (h) => h.title,
      );
      expect(istTitles).toEqual(['Weekend Habit']);
    } finally {
      jest.useRealTimers();
    }
  });
});
