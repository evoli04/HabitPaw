import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { requestTimingMiddleware } from './common/middleware/request-timing.middleware';
import { createValidationPipe } from './common/pipes/validation.pipe';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const configService = app.get(ConfigService);

  // Trust loopback reverse proxies (e.g. Caddy on 127.0.0.1) so req.ip reflects
  // the real client IP for auth throttling without trusting arbitrary headers.
  app.set('trust proxy', 'loopback');

  if (configService.get<boolean>('PERF_LOG')) {
    app.use(requestTimingMiddleware);
  }

  app.setGlobalPrefix('api');
  app.useGlobalPipes(createValidationPipe());

  if (configService.get<boolean>('SWAGGER_ENABLED') === true) {
    const config = new DocumentBuilder()
      .setTitle('HabitPaw API')
      .setDescription('HabitPaw backend API')
      .setVersion('1.0')
      .addBearerAuth(
        { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        'access-token',
      )
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  const host = configService.get<string>('HOST', '0.0.0.0');
  const port = configService.get<number>('PORT', 3000);
  await app.listen(port, host);
}

void bootstrap();
