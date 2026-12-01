import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AuthModule } from '../src/auth/auth.module';
import { AuthThrottlerGuard } from '../src/auth/guards/auth-throttler.guard';
import { ApiExceptionFilter } from '../src/common/filters/api-exception.filter';
import { HealthController } from '../src/common/health/health.controller';
import { createRequestTimingMiddleware } from '../src/common/middleware/request-timing.middleware';
import { createValidationPipe } from '../src/common/pipes/validation.pipe';
import { envValidationSchema } from '../src/config/env.validation';
import { PrismaModule } from '../src/prisma/prisma.module';
import { PrismaService } from '../src/prisma/prisma.service';

interface AuthBody {
  accessToken: string;
  refreshToken: string;
}

describe('Auth Lockout, Logout Race & Request-Id (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const uniqueTag = randomUUID().slice(0, 8);
  const existingEmail = `polish-lock-${uniqueTag}@example.com`;
  const unknownEmail = `polish-unknown-${uniqueTag}@example.com`;
  const resetEmail = `polish-reset-${uniqueTag}@example.com`;
  const raceEmail = `polish-race-${uniqueTag}@example.com`;
  const password = 'StrongPassword123!';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          validationSchema: envValidationSchema,
          isGlobal: true,
        }),
        PrismaModule,
        AuthModule,
      ],
      controllers: [HealthController],
      providers: [{ provide: APP_FILTER, useClass: ApiExceptionFilter }],
    })
      // Bypass per-IP throttling so per-account 10-failure lockout can be tested from loopback.
      .overrideGuard(AuthThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleFixture.createNestApplication();
    app.use(
      createRequestTimingMiddleware({ enabled: false, logFormat: 'text' }),
    );
    app.setGlobalPrefix('api');
    app.useGlobalPipes(createValidationPipe());
    await app.init();

    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.profile.deleteMany({
        where: { email: { in: [existingEmail, resetEmail, raceEmail] } },
      });
    }
    if (app) {
      await app.close();
    }
  });

  it('sets X-Request-Id header (preserving valid and replacing invalid)', async () => {
    const validRes = await request(app.getHttpServer())
      .get('/api/health')
      .set('X-Request-Id', 'mobile-req-123456')
      .expect(200);
    expect(validRes.headers['x-request-id']).toBe('mobile-req-123456');

    const invalidRes = await request(app.getHttpServer())
      .get('/api/health')
      .set('X-Request-Id', 'bad id!')
      .expect(200);
    expect(invalidRes.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it('locks out both existing and unknown emails with 429 TOO_MANY_ATTEMPTS + Retry-After after 10 failures', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: existingEmail, password, name: 'Lock User' })
      .expect(201);

    for (let i = 0; i < 10; i += 1) {
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: existingEmail, password: 'WrongPassword!' })
        .expect(401);

      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: unknownEmail, password: 'WrongPassword!' })
        .expect(401);
    }

    const existingLocked = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: existingEmail, password })
      .expect(429);
    expect(existingLocked.body).toMatchObject({
      statusCode: 429,
      code: 'TOO_MANY_ATTEMPTS',
    });
    expect(Number(existingLocked.headers['retry-after'])).toBeGreaterThan(0);

    const unknownLocked = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: unknownEmail, password })
      .expect(429);
    expect(unknownLocked.body).toEqual(existingLocked.body);
    expect(Number(unknownLocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('resets failed login counter after a successful login', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: resetEmail, password, name: 'Reset Counter' })
      .expect(201);

    for (let i = 0; i < 6; i += 1) {
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: resetEmail, password: 'WrongPassword!' })
        .expect(401);
    }

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: resetEmail, password })
      .expect(200);

    // 6 more failures after reset should not trigger 429 yet
    for (let i = 0; i < 6; i += 1) {
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: resetEmail, password: 'WrongPassword!' })
        .expect(401);
    }
  });

  it('does not revoke other active sessions when a logged-out refresh token is presented', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: raceEmail, password, name: 'Multi Session' })
      .expect(201);

    const s1 = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: raceEmail, password })
      .expect(200);
    const s2 = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: raceEmail, password })
      .expect(200);

    const token1 = (s1.body as AuthBody).refreshToken;
    const token2 = (s2.body as AuthBody).refreshToken;

    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .send({ refreshToken: token1 })
      .expect(204);

    // Refreshing logged-out token1 returns 401 INVALID_REFRESH_TOKEN and preserves session 2
    const staleRes = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: token1 })
      .expect(401);
    expect(staleRes.body).toMatchObject({ code: 'INVALID_REFRESH_TOKEN' });

    const s2Refresh = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: token2 })
      .expect(200);
    const rotated2 = (s2Refresh.body as AuthBody).refreshToken;

    // Reusing a rotated token (token2) DOES trigger reuse detection and revokes rotated2
    const reuseRes = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: token2 })
      .expect(401);
    expect(reuseRes.body).toMatchObject({ code: 'REFRESH_TOKEN_REUSED' });

    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: rotated2 })
      .expect(401);
  });
});
