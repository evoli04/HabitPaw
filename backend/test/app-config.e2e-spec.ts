import { Controller, Get, INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { AppConfigModule } from '../src/app-config/app-config.module';
import { envValidationSchema } from '../src/config/env.validation';
import { createValidationPipe } from '../src/common/pipes/validation.pipe';

@Controller('throttled-probe')
class ThrottledProbeController {
  @Get()
  ping() {
    return { ok: true };
  }
}

describe('AppConfig (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(createValidationPipe());
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('GET /api/app-config is public, returns contract shape and Cache-Control: public, max-age=300', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/app-config')
      .expect(200);

    expect(res.headers['cache-control']).toBe('public, max-age=300');
    expect(res.body).toEqual({
      minSupportedVersion: expect.stringMatching(/^\d+\.\d+\.\d+$/) as string,
      latestVersion: expect.stringMatching(/^\d+\.\d+\.\d+$/) as string,
      updateUrl: expect.any(String) as string,
      maintenance: expect.any(Boolean) as boolean,
      maintenanceMessage: null,
    });
  });

  it('GET /api/app-config is exempt from global throttling (@SkipThrottle)', async () => {
    const tightModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          validationSchema: envValidationSchema,
          isGlobal: true,
        }),
        ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 2 }]),
        AppConfigModule,
      ],
      controllers: [ThrottledProbeController],
      providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
    }).compile();

    const tightApp = tightModule.createNestApplication<INestApplication<App>>();
    tightApp.setGlobalPrefix('api');
    await tightApp.init();

    try {
      // Non-skipped probe route gets throttled on the 3rd request.
      await request(tightApp.getHttpServer())
        .get('/api/throttled-probe')
        .expect(200);
      await request(tightApp.getHttpServer())
        .get('/api/throttled-probe')
        .expect(200);
      await request(tightApp.getHttpServer())
        .get('/api/throttled-probe')
        .expect(429);

      // /api/app-config stays 200 across repeated requests.
      for (let i = 0; i < 5; i += 1) {
        await request(tightApp.getHttpServer())
          .get('/api/app-config')
          .expect(200);
      }
    } finally {
      await tightApp.close();
    }
  });
});
