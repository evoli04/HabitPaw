# Module: common

`src/common/` — cross-cutting decorators, shared interfaces, error handling, validation pipe, request timing middleware, and health check.

## Files

| File | Role |
|---|---|
| `exceptions/api.exception.ts` | `ApiException(statusCode, code, message)` — structured HTTP exception for contract error codes |
| `filters/api-exception.filter.ts` | global `APP_FILTER` normalizing every error to `{ statusCode, code, message }`; maps `ThrottlerException` → `429 THROTTLED`, validation arrays → `400 VALIDATION_FAILED`, masks `500` internals in responses, and logs `requestId` + stack trace on 500 errors without headers or bodies |
| `pipes/validation.pipe.ts` | `createValidationPipe()` — `whitelist`, `forbidNonWhitelisted`, `transform`, and custom `exceptionFactory` throwing `400 VALIDATION_FAILED` |
| `middleware/request-timing.middleware.ts` | assigns `X-Request-Id` (`[A-Za-z0-9-]{8,64}` or `randomUUID`) to every request/response and logs access/timing when `ACCESS_LOG` (default `true` in production) or `PERF_LOG` is enabled (`LOG_FORMAT=text\|json`, no query strings, headers, or bodies) |
| `decorators/public.decorator.ts` | `@Public()` — exempts a route/controller from the global `JwtAuthGuard` |
| `decorators/current-user.decorator.ts` | `@CurrentUser()` — reads `request.user` typed as `AuthenticatedUser` |
| `decorators/timezone.decorator.ts` | `@UserTimezone()` — validates `X-Timezone` IANA header (fallback `UTC`) |
| `interfaces/authenticated-user.interface.ts` | `AuthenticatedUser { id: string; email: string }` (`id` = `Profile.id`) |
| `health/health.controller.ts` | `GET /api/health` → `SELECT 1` (≤2 s timeout): `{ status: 'ok', db: 'up' }` (200) or `{ status: 'error', db: 'down' }` (503). `@Public()` and `@SkipThrottle()` |

## Bootstrap & Global Throttling

- `main.ts` delegates HTTP setup to `configureApp()` in `src/app.setup.ts`: enables `helmet()` (with Swagger UI CSP allowances only when `SWAGGER_ENABLED=true`), optional `CORS_ORIGINS` allowlist (`methods: GET,POST,PATCH,PUT,DELETE,OPTIONS`, `allowedHeaders: Content-Type,Authorization,X-Timezone`, `credentials: false`), `trust proxy` (`loopback`), and `app.enableShutdownHooks()`.
- `AppModule` holds the ONLY `ThrottlerModule` registration (it is global; a second `forRoot*` call silently overrides the first and previously limited every route to the AI limits). It defines two named throttlers: `default` (120 requests/min/IP, enforced app-wide by the global `AppThrottlerGuard`) and `ai` (`AI_THROTTLE_LIMIT` per `AI_THROTTLE_TTL_MS`, enforced only by `AiThrottlerGuard` on the AI endpoints; `AppThrottlerGuard` skips it). `/api/health` and `/api/app-config` are excluded via `@SkipThrottle()`.

## Usage pattern

```ts
@Get()
findAll(@CurrentUser() user: AuthenticatedUser) {
  return this.service.findAll(user.id);
}
```
