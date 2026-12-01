# HabitPaw Backend

NestJS 11 + Prisma 6.19.3 + TypeScript API for HabitPaw.

- **Database:** Local / self-hosted PostgreSQL 14+ (single `DATABASE_URL`).
- **Auth:** Self-hosted email + password (`scrypt` password hashing, HS256 JWT access tokens, rotating opaque refresh tokens with reuse detection).
- **AI Suggestions:** Bring Your Own Key (BYOK) — the server stores no LLM API keys; clients send provider credentials per request via `X-LLM-*` headers (Gemini, OpenAI, Anthropic, or OpenAI-compatible endpoints).

## Local Setup

```bash
cd backend
npm ci
cp .env.example .env   # set DATABASE_URL and JWT_SECRET (min 32 chars)
npx prisma generate
npx prisma migrate deploy
npm run start:dev
```

Swagger UI is served at `http://localhost:3000/api/docs` only when `SWAGGER_ENABLED=true`.

## Commands

```bash
npm run build            # compile to dist/
npm run start:prod       # run node dist/main
npm test                 # Jest unit tests
npm run test:e2e         # Jest E2E tests (requires local PostgreSQL)
npm run lint             # ESLint
npx prisma migrate status
```

See [Architecture.md](Architecture.md) and [docs/](docs/database.md) for architecture, schema, and module documentation.
