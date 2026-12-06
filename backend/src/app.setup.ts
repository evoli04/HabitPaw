import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { createRequestTimingMiddleware } from './common/middleware/request-timing.middleware';
import { createValidationPipe } from './common/pipes/validation.pipe';

export const CORS_ALLOWED_METHODS = [
  'GET',
  'POST',
  'PATCH',
  'PUT',
  'DELETE',
  'OPTIONS',
];

export const CORS_ALLOWED_HEADERS = [
  'Content-Type',
  'Authorization',
  'X-Timezone',
];

/**
 * Applies production HTTP middleware, security headers, CORS policy, prefix,
 * and validation pipe so main.ts and e2e tests share the exact same setup.
 */
export function configureApp(app: NestExpressApplication): {
  swaggerEnabled: boolean;
} {
  const configService = app.get(ConfigService);

  // Trust loopback reverse proxies (e.g. Caddy on 127.0.0.1) so req.ip reflects
  // the real client IP for auth throttling without trusting arbitrary headers.
  app.set('trust proxy', 'loopback');

  const swaggerEnabled = configService.get<boolean>('SWAGGER_ENABLED') === true;
  // Default Cross-Origin-Resource-Policy: same-origin only restricts no-cors
  // subresource embeds; browser CORS fetch() requests remain allowed whenever
  // Access-Control-Allow-Origin matches.
  app.use(
    helmet(
      swaggerEnabled
        ? {
            contentSecurityPolicy: {
              directives: {
                ...helmet.contentSecurityPolicy.getDefaultDirectives(),
                'script-src': ["'self'", "'unsafe-inline'"],
                'style-src': ["'self'", "'unsafe-inline'"],
                'img-src': ["'self'", 'data:', 'https:'],
              },
            },
          }
        : undefined,
    ),
  );

  const rawCorsOrigins = configService.get<string>('CORS_ORIGINS', '');
  const corsOrigins = rawCorsOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  if (corsOrigins.length > 0) {
    // Auth uses Bearer JWT headers rather than cookies, so credentials stay off.
    app.enableCors({
      origin: corsOrigins,
      methods: CORS_ALLOWED_METHODS,
      allowedHeaders: CORS_ALLOWED_HEADERS,
      credentials: false,
    });
  }

  app.enableShutdownHooks();

  const accessLogEnabled =
    configService.get<boolean>('ACCESS_LOG', false) ||
    configService.get<boolean>('PERF_LOG', false);
  const logFormat = configService.get<'text' | 'json'>('LOG_FORMAT', 'text');
  app.use(
    createRequestTimingMiddleware({
      enabled: accessLogEnabled,
      logFormat,
    }),
  );

  app.setGlobalPrefix('api');
  app.useGlobalPipes(createValidationPipe());

  return { swaggerEnabled };
}
