import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { createValidationPipe } from '../src/common/pipes/validation.pipe';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Throttling layout (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const email = `throttle-${randomUUID().slice(0, 8)}@example.com`;
  let token = '';
  let aiLimit = 5;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(createValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
    aiLimit = app.get(ConfigService).get<number>('AI_THROTTLE_LIMIT', 5);

    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password: 'StrongPassword123!', name: 'Throttle Cat' })
      .expect(201);
    token = (res.body as { accessToken: string }).accessToken;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.profile.deleteMany({ where: { email } });
    }
    if (app) {
      await app.close();
    }
  });

  it('allows an authenticated user to call GET /api/habits 20 times in a row', async () => {
    for (let i = 0; i < 20; i++) {
      await request(app.getHttpServer())
        .get('/api/habits')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    }
  });

  it('limits only the AI endpoint to AI_THROTTLE_LIMIT, leaving other routes at 200', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < aiLimit + 1; i++) {
      const res = await request(app.getHttpServer())
        .post('/api/ai/habit-suggestions')
        .set('Authorization', `Bearer ${token}`)
        .send({ goal: 'drink more water' });
      statuses.push(res.status);
    }
    expect(statuses.slice(0, aiLimit).every((s) => s !== 429)).toBe(true);
    expect(statuses[aiLimit]).toBe(429);

    await request(app.getHttpServer())
      .get('/api/habits')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });
});
