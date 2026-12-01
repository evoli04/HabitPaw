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

interface RefreshBody {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

describe('Auth & Habits (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const uniqueTag = randomUUID().slice(0, 8);
  const testEmail = `e2e-${uniqueTag}@example.com`;
  const testPassword = 'StrongPassword123!';
  const testName = 'E2E Cat';

  let accessToken = '';
  let refreshToken = '';
  let rotatedRefreshToken = '';
  let createdHabitId = '';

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
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(createValidationPipe());
    await app.init();

    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.profile.deleteMany({ where: { email: testEmail } });
    }
    if (app) {
      await app.close();
    }
  });

  it('GET /api/health is public and returns ok with db up', async () => {
    await request(app.getHttpServer())
      .get('/api/health')
      .expect(200)
      .expect({ status: 'ok', db: 'up' });
  });

  it('rejects protected routes without a bearer token with 401 UNAUTHORIZED', async () => {
    const meRes = await request(app.getHttpServer())
      .get('/api/auth/me')
      .expect(401);
    expect(meRes.body).toMatchObject({
      statusCode: 401,
      code: 'UNAUTHORIZED',
    });

    const habitsRes = await request(app.getHttpServer())
      .get('/api/habits')
      .expect(401);
    expect(habitsRes.body).toMatchObject({
      statusCode: 401,
      code: 'UNAUTHORIZED',
    });
  });

  it('POST /api/auth/register returns 400 VALIDATION_FAILED on invalid payload or common password', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'not-an-email', password: 'short', name: '' })
      .expect(400);

    expect(res.body).toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_FAILED',
    });
    expect(typeof (res.body as { message: unknown }).message).toBe('string');

    const commonPwRes = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: `weak-${uniqueTag}@example.com`,
        password: 'password',
        name: 'Weak Pw',
      })
      .expect(400);
    expect(commonPwRes.body).toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_FAILED',
    });
  });

  it('POST /api/auth/register creates user and returns tokens', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: `  ${testEmail.toUpperCase()} `,
        password: testPassword,
        name: `  ${testName}  `,
      })
      .expect(201);

    const body = res.body as AuthBody;
    expect(body.accessToken).toBeTruthy();
    expect(body.refreshToken).toBeTruthy();
    expect(typeof body.expiresIn).toBe('number');
    expect(body.expiresIn).toBeGreaterThan(0);
    expect(body.user).toMatchObject({
      email: testEmail,
      name: testName,
    });
    expect(body.user.id).toBeTruthy();
    expect(body.user.createdAt).toBeTruthy();

    accessToken = body.accessToken;
    refreshToken = body.refreshToken;
  });

  it('POST /api/auth/register returns 409 EMAIL_TAKEN for duplicate email', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: testEmail,
        password: testPassword,
        name: 'Duplicate User',
      })
      .expect(409);

    expect(res.body).toMatchObject({
      statusCode: 409,
      code: 'EMAIL_TAKEN',
    });
  });

  it('POST /api/auth/login returns 401 INVALID_CREDENTIALS for wrong password and unknown email with identical message', async () => {
    const wrongPwRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: testEmail, password: 'WrongPassword123!' })
      .expect(401);

    const unknownEmailRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({
        email: `unknown-${uniqueTag}@example.com`,
        password: testPassword,
      })
      .expect(401);

    expect(wrongPwRes.body).toMatchObject({
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
    });
    expect(unknownEmailRes.body).toEqual(wrongPwRes.body);
  });

  it('POST /api/auth/login returns 200 with tokens and user', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: testEmail, password: testPassword })
      .expect(200);

    const body = res.body as AuthBody;
    expect(body.accessToken).toBeTruthy();
    expect(body.refreshToken).toBeTruthy();
    expect(body.user.email).toBe(testEmail);

    accessToken = body.accessToken;
    refreshToken = body.refreshToken;
  });

  it('GET /api/auth/me returns the authenticated profile', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(res.body).toMatchObject({
      email: testEmail,
      name: testName,
      coinBalance: 0,
    });
  });

  it('POST /api/auth/refresh rotates the refresh token', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken })
      .expect(200);

    const body = res.body as RefreshBody;
    expect(body.accessToken).toBeTruthy();
    expect(body.refreshToken).toBeTruthy();
    expect(body.refreshToken).not.toBe(refreshToken);
    expect(body.expiresIn).toBeGreaterThan(0);

    accessToken = body.accessToken;
    rotatedRefreshToken = body.refreshToken;

    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
  });

  it('POST /api/auth/refresh detects reuse of old token (401 REFRESH_TOKEN_REUSED) and revokes all user sessions', async () => {
    const reuseRes = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken })
      .expect(401);

    expect(reuseRes.body).toMatchObject({
      statusCode: 401,
      code: 'REFRESH_TOKEN_REUSED',
    });

    // The newly rotated token must also have been revoked by reuse detection (`reuse_detected`).
    const followUpRes = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: rotatedRefreshToken })
      .expect(401);

    expect(followUpRes.body).toMatchObject({
      statusCode: 401,
      code: 'INVALID_REFRESH_TOKEN',
    });
  });

  it('POST /api/habits and GET /api/habits work with the authenticated user', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/habits')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        title: 'Drink Water',
        description: '2 liters per day',
        frequency: 'daily',
      })
      .expect(201);

    const created = createRes.body as { id: string; title: string };
    expect(created.id).toBeTruthy();
    expect(created.title).toBe('Drink Water');
    createdHabitId = created.id;

    const listRes = await request(app.getHttpServer())
      .get('/api/habits')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const list = listRes.body as Array<{ id: string; title: string }>;
    expect(list.some((h) => h.id === createdHabitId)).toBe(true);

    // Non-UUID :id returns 400 rather than Postgres 500
    await request(app.getHttpServer())
      .get('/api/habits/not-a-uuid')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(400);

    // Blank habit title is rejected
    await request(app.getHttpServer())
      .post('/api/habits')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ title: '   ' })
      .expect(400);

    // PATCH can set isActive=false, set reminderTime/description, and clear them with null
    const setRes = await request(app.getHttpServer())
      .patch(`/api/habits/${createdHabitId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        isActive: false,
        description: 'Temp note',
        reminderTime: '08:30',
      })
      .expect(200);
    expect(setRes.body).toMatchObject({
      id: createdHabitId,
      isActive: false,
      description: 'Temp note',
    });
    expect(
      (setRes.body as { reminderTime: string | null }).reminderTime,
    ).toBeTruthy();

    const clearRes = await request(app.getHttpServer())
      .patch(`/api/habits/${createdHabitId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        isActive: true,
        description: null,
        reminderTime: null,
      })
      .expect(200);
    expect(clearRes.body).toMatchObject({
      id: createdHabitId,
      isActive: true,
      description: null,
      reminderTime: null,
    });
  });

  it('POST /api/auth/logout is idempotent (204) and revokes the refresh token', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: testEmail, password: testPassword })
      .expect(200);

    const sessionRefreshToken = (loginRes.body as AuthBody).refreshToken;

    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .send({ refreshToken: sessionRefreshToken })
      .expect(204);

    // Idempotent second call
    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .send({ refreshToken: sessionRefreshToken })
      .expect(204);

    // Revoked token cannot be refreshed (logout returns INVALID_REFRESH_TOKEN, not reuse)
    const refreshRes = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: sessionRefreshToken })
      .expect(401);

    expect(refreshRes.body).toMatchObject({
      statusCode: 401,
      code: 'INVALID_REFRESH_TOKEN',
    });
  });
});
