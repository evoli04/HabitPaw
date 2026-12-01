# Module: app-config

`src/app-config/` — public endpoint returning mobile app version requirements and maintenance mode flags (`GET /api/app-config`).

## Files

| File | Role |
|---|---|
| `app-config.module.ts` | declares `AppConfigController` and provides `AppConfigService` |
| `app-config.controller.ts` | `@Public()`, `@SkipThrottle()`, sets `Cache-Control: public, max-age=300` on `GET /api/app-config` |
| `app-config.service.ts` | reads `MIN_APP_VERSION`, `LATEST_APP_VERSION`, `APP_UPDATE_URL`, `MAINTENANCE_MODE`, `MAINTENANCE_MESSAGE` from `ConfigService` |
| `dto/app-config-response.dto.ts` | Swagger response schema |

## Route

| Method | Path | Auth | Throttled | Headers | Response |
|---|---|---|---|---|---|
| `GET` | `/api/app-config` | `@Public()` | no (`@SkipThrottle()`) | `Cache-Control: public, max-age=300` | `{ minSupportedVersion, latestVersion, updateUrl, maintenance, maintenanceMessage }` |
