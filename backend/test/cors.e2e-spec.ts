import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';

const ALLOWED_ORIGIN = 'https://semi-bicer.github.io';
const DISALLOWED_ORIGIN = 'https://evil.example.com';

describe('CORS & Helmet (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let previousCorsOrigins: string | undefined;

  const uniqueTag = randomUUID().slice(0, 8);
  const email = `cors-${uniqueTag}@example.com`;
  const password = 'StrongPassword123!';

  beforeAll(async () => {
    previousCorsOrigins = process.env.CORS_ORIGINS;
    process.env.CORS_ORIGINS = ALLOWED_ORIGIN;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (previousCorsOrigins === undefined) {
      delete process.env.CORS_ORIGINS;
    } else {
      process.env.CORS_ORIGINS = previousCorsOrigins;
    }

    if (prisma) {
      await prisma.profile.deleteMany({ where: { email } });
    }
    if (app) {
      await app.close();
    }
  });

  it('responds to OPTIONS /api/auth/me preflight for allowed origin with expected Access-Control-Allow-* headers', async () => {
    const res = await request(app.getHttpServer())
      .options('/api/auth/me')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Access-Control-Request-Method', 'DELETE')
      .set('Access-Control-Request-Headers', 'authorization,content-type')
      .expect(204);

    expect(res.headers['access-control-allow-origin']).toBe(ALLOWED_ORIGIN);
    expect(res.headers['access-control-allow-methods']).toBe(
      'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    );
    expect(res.headers['access-control-allow-headers']).toBe(
      'Content-Type,Authorization,X-Timezone',
    );
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
    expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
  });

  it('allows mobile X-Timezone header in preflight', async () => {
    const res = await request(app.getHttpServer())
      .options('/api/habits/today')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'authorization,x-timezone')
      .expect(204);

    expect(res.headers['access-control-allow-origin']).toBe(ALLOWED_ORIGIN);
    expect(res.headers['access-control-allow-headers']).toContain('X-Timezone');
  });

  it('omits Access-Control-Allow-Origin on OPTIONS /api/auth/me for disallowed origin', async () => {
    const res = await request(app.getHttpServer())
      .options('/api/auth/me')
      .set('Origin', DISALLOWED_ORIGIN)
      .set('Access-Control-Request-Method', 'DELETE')
      .set('Access-Control-Request-Headers', 'authorization,content-type')
      .expect(204);

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('supports cross-origin POST /api/auth/login and DELETE /api/auth/me from allowed origin and omits ACAO for disallowed origin', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password, name: 'Cors User' })
      .expect(201);

    const disallowedRes = await request(app.getHttpServer())
      .get('/api/health')
      .set('Origin', DISALLOWED_ORIGIN)
      .expect(200);
    expect(
      disallowedRes.headers['access-control-allow-origin'],
    ).toBeUndefined();

    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('Origin', ALLOWED_ORIGIN)
      .send({ email, password })
      .expect(200);

    expect(loginRes.headers['access-control-allow-origin']).toBe(
      ALLOWED_ORIGIN,
    );
    expect(
      loginRes.headers['access-control-allow-credentials'],
    ).toBeUndefined();
    expect(loginRes.headers['cross-origin-resource-policy']).toBe(
      'same-origin',
    );

    const { accessToken } = loginRes.body as { accessToken: string };
    const deleteRes = await request(app.getHttpServer())
      .delete('/api/auth/me')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ password })
      .expect(204);

    expect(deleteRes.headers['access-control-allow-origin']).toBe(
      ALLOWED_ORIGIN,
    );
    expect(
      deleteRes.headers['access-control-allow-credentials'],
    ).toBeUndefined();
  });
});
