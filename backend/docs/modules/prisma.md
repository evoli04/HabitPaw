# Module: prisma

`src/prisma/` — wraps `PrismaClient` as a global injectable NestJS provider.

## Files

| File | Role |
|---|---|
| `prisma.module.ts` | `@Global()` module providing/exporting `PrismaService` |
| `prisma.service.ts` | `PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy` |

## Lifecycle & logging

- `onModuleInit()` awaits `this.$connect()` so connection setup happens at boot instead of on the first user request.
- `onModuleDestroy()` awaits `this.$disconnect()`.
- When `PERF_LOG=true` (read via `ConfigService`), Prisma emits query events and `PrismaService` logs only `event.duration` and parameterized `event.query` — never `event.params`.

## Schema

Full model reference: [../database.md](../database.md). Uses a single `DATABASE_URL` pointing at PostgreSQL 14+.
