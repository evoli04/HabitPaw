# HabitPaw Backend — Architecture

Habit tracker API with a cat-mood gamification layer. Self-hosted NestJS 11 backend backed by local PostgreSQL 14+, own email/password JWT auth, and BYOK multi-provider AI suggestions.

## Tech stack

| Layer | Choice | Notes |
|---|---|---|
| Runtime/framework | NestJS 11 | modular DI, Express adapter |
| Language | TypeScript 5.7 | `strictNullChecks` on |
| ORM | Prisma 6.19.3 (pinned) | in `dependencies` so `npx prisma generate` / `migrate deploy` run under `npm ci --omit=dev` |
| Database | PostgreSQL 14+ | single `DATABASE_URL`, baseline migration in `prisma/migrations/` |
| Auth | Own email+password (`scrypt`) + HS256 JWT + rotating refresh tokens | `@nestjs/jwt`, `passport-jwt`, `node:crypto` |
| Validation & errors | `class-validator` + global `ApiExceptionFilter` | uniform `{ statusCode, code, message }` error envelope |
| Config | `@nestjs/config` + Joi | `src/config/env.validation.ts` |
| API docs | `@nestjs/swagger` (OpenAPI 3) | served at `/api/docs` only when `SWAGGER_ENABLED=true` |
| AI (BYOK) | Gemini / OpenAI / Anthropic / OpenAI-compatible | user supplies key per request via `X-LLM-*` headers — see [docs/modules/ai.md](docs/modules/ai.md) |
| Rate limiting | Per-IP `AuthThrottlerGuard` + `@nestjs/throttler` in `AiModule` | returns `429 THROTTLED` |

## Dev commands

Run from `backend/`:

| Command | Purpose |
|---|---|
| `npm run start:dev` | dev server, watch mode |
| `npm run build` | `nest build` → `dist/` |
| `npm run start:prod` | run built output (`node dist/main`) |
| `npm run lint` | eslint --fix over `src`/`test` |
| `npm run format` | prettier --write |
| `npm test` | unit tests (jest) |
| `npm run test:e2e` | e2e tests (`test/jest-e2e.json`) |
| `npx prisma migrate deploy` | apply migrations to `DATABASE_URL` |
| `npx prisma migrate status` | check migration status |
| `npx prisma generate` | regenerate the Prisma client |

## Request flow

```
client
  → /api  (global prefix, main.ts)
  → requestTimingMiddleware (only when PERF_LOG=true; logs method, path, status, ms — never headers/body)
  → JwtAuthGuard (global, APP_GUARD in AuthModule)
      - skipped if route/controller has @Public()
      - otherwise: verifies HS256 bearer JWT with JWT_SECRET
      - attaches AuthenticatedUser { id, email } to request.user
  → Route guards (AuthThrottlerGuard on register/login/refresh; ThrottlerGuard on AI routes)
  → ValidationPipe (whitelist + forbidNonWhitelisted + transform → 400 VALIDATION_FAILED)
  → Controller (@CurrentUser() reads request.user)
  → Service (business logic, always scoped by userId)
  → PrismaService → PostgreSQL 14+
  → ApiExceptionFilter (global APP_FILTER → { statusCode, code, message })
```

## Auth flow

The backend owns registration, login, token rotation, and logout under `/api/auth/*`:

- `POST /api/auth/register` — creates a `profiles` row (`scrypt` password hash) and returns `{ accessToken, refreshToken, expiresIn, user }`.
- `POST /api/auth/login` — verifies credentials (constant-time `timingSafeEqual` with dummy hash fallback for unknown emails) and returns `{ accessToken, refreshToken, expiresIn, user }`.
- `POST /api/auth/refresh` — rotates the opaque refresh token (revokes old, issues new). Presenting an already-revoked token revokes **all** of that user's refresh tokens and returns `401 REFRESH_TOKEN_REUSED`.
- `POST /api/auth/logout` — idempotently revokes a refresh token (`204`).
- `GET /api/auth/me` — returns `{ id, email, name, coinBalance, createdAt }` for the authenticated user.

See [docs/modules/auth.md](docs/modules/auth.md) for full details.

## Module index

- [docs/modules/auth.md](docs/modules/auth.md) — registration, login, refresh rotation, HS256 JWT guard, auth throttling
- [docs/modules/habits.md](docs/modules/habits.md) — habit CRUD + daily completion tracking
- [docs/modules/ai.md](docs/modules/ai.md) — BYOK multi-provider habit suggestions & connection test
- [docs/modules/progress.md](docs/modules/progress.md) — chart data for the İlerleme screen: day series, streaks, per-habit breakdown
- [docs/modules/coins.md](docs/modules/coins.md) — coin balance + append-only ledger, habit reward payout
- [docs/modules/shop.md](docs/modules/shop.md) — accessory catalog, purchases, equipped item

Cross-cutting:

- [docs/database.md](docs/database.md) — Prisma schema and PostgreSQL 14 baseline migration
- [docs/deployment.md](docs/deployment.md) — self-hosted Ubuntu + PostgreSQL 14 + PM2 + Caddy layout
- [docs/performance.md](docs/performance.md) — query batching history and `PERF_LOG` notes
- [docs/modules/prisma.md](docs/modules/prisma.md) — global Prisma client module
- [docs/modules/common.md](docs/modules/common.md) — error filter, validation pipe, `@Public()`/`@CurrentUser()`, health check
- [docs/modules/config.md](docs/modules/config.md) — env validation

## Env vars

Validated in `src/config/env.validation.ts` (Joi). Template in `.env.example`. Loaded from `process.cwd()` (`backend/.env`).

| Var | Required | Default | Purpose |
|---|---|---|---|
| `NODE_ENV` | yes | — | `production` \| `development` \| `test` |
| `HOST` | no | `0.0.0.0` | bind interface (`127.0.0.1` in production behind Caddy) |
| `PORT` | no | `3000` | HTTP port (`3002` in production) |
| `DATABASE_URL` | yes | — | PostgreSQL connection string |
| `JWT_SECRET` | yes | — | HS256 signing secret (min 32 chars) |
| `JWT_ACCESS_TTL` | no | `15m` | access token TTL |
| `JWT_REFRESH_TTL_DAYS` | no | `30` | refresh token lifetime in days |
| `AUTH_THROTTLE_LIMIT` | no | `10` | max requests per IP per window on register/login/refresh |
| `AUTH_THROTTLE_TTL_MS` | no | `60000` | auth throttle window in ms |
| `AI_THROTTLE_LIMIT` | no | `5` | max requests per window on AI suggestions |
| `AI_THROTTLE_TTL_MS` | no | `3600000` | AI throttle window in ms |
| `LLM_TIMEOUT_MS` | no | `35000` | timeout for outbound BYOK LLM requests (below mobile's 45 s timeout) |
| `LLM_ALLOW_PRIVATE_BASE_URL` | no | `false` | dev only: allow `http://` and private IPs for `openai-compatible` base URLs |
| `SWAGGER_ENABLED` | no | `false` | gates Swagger UI at `/api/docs` |
| `PERF_LOG` | no | `false` | logs request timing (path/status/ms only) and parameterized SQL duration (never params/headers/bodies) |

## Security invariants

- BYOK API keys (`X-LLM-Api-Key`) are never stored in the database and never logged by `PERF_LOG`, Prisma query logs, or `ApiExceptionFilter`.
- `ApiExceptionFilter` never leaks internal error messages or stack traces on `500` responses.
- `main.ts` sets `trust proxy` to `loopback` so `req.ip` reflects the client IP behind local Caddy without trusting spoofed headers from untrusted peers.
