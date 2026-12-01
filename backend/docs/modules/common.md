# Module: common

`src/common/` — cross-cutting decorators, shared interfaces, error handling, validation pipe, request timing middleware, and health check.

## Files

| File | Role |
|---|---|
| `exceptions/api.exception.ts` | `ApiException(statusCode, code, message)` — structured HTTP exception for contract error codes |
| `filters/api-exception.filter.ts` | global `APP_FILTER` normalizing every error to `{ statusCode, code, message }`; maps `ThrottlerException` → `429 THROTTLED`, validation arrays → `400 VALIDATION_FAILED`, and masks `500` internals without logging headers or bodies |
| `pipes/validation.pipe.ts` | `createValidationPipe()` — `whitelist`, `forbidNonWhitelisted`, `transform`, and custom `exceptionFactory` throwing `400 VALIDATION_FAILED` |
| `middleware/request-timing.middleware.ts` | optional `PERF_LOG=true` middleware logging `<METHOD> <PATH> <STATUS> <DURATION>ms` (no query strings, headers, or bodies) |
| `decorators/public.decorator.ts` | `@Public()` — exempts a route/controller from the global `JwtAuthGuard` |
| `decorators/current-user.decorator.ts` | `@CurrentUser()` — reads `request.user` typed as `AuthenticatedUser` |
| `interfaces/authenticated-user.interface.ts` | `AuthenticatedUser { id: string; email: string }` (`id` = `Profile.id`) |
| `health/health.controller.ts` | `GET /api/health` → `SELECT 1` (≤2 s timeout): `{ status: 'ok', db: 'up' }` (200) or `{ status: 'error', db: 'down' }` (503). `@Public()` and `@SkipThrottle()` |

## Bootstrap & Global Throttling

- `main.ts` enables `helmet()` (with Swagger UI CSP allowances only when `SWAGGER_ENABLED=true`), optional `CORS_ORIGINS` allowlist, `trust proxy` (`loopback`), and `app.enableShutdownHooks()`.
- `AppModule` applies a global `ThrottlerGuard` (120 requests/min/IP); `/api/health` is excluded via `@SkipThrottle()`.

## Usage pattern

```ts
@Get()
findAll(@CurrentUser() user: AuthenticatedUser) {
  return this.service.findAll(user.id);
}
```
