# Performance

## Current self-hosted architecture

The backend now runs co-located with PostgreSQL 14 on `127.0.0.1:5432` (~1 ms RTT instead of the ~50 ms remote RTT measured during the earlier cloud setup), with local HS256 JWT verification (zero external JWKS HTTP calls) and `PrismaService.$connect()` awaited at boot.

## Query-count optimizations (retained)

- **Zero DB queries in `JwtStrategy.validate`:** profiles are created at registration (`POST /api/auth/register`), so authenticated requests do not upsert or query `profiles` inside the guard.
- **`$connect()` awaited in `PrismaService.onModuleInit`:** removes cold-connection latency from the first request.
- **Batched queries and single-statement writes:**
  - `POST /habits/:id/complete` and `DELETE /habits/:id/complete` execute as single CTE SQL statements.
  - `PATCH /habits/:id` and `DELETE /habits/:id` scope by `{ id, userId }` in one statement.
  - `GET /habits/today` uses a filtered `_count` instead of loading full completion arrays.
  - `CoinsService.awardHabitReward` uses array-form `$transaction`; `CoinsService.spend` uses conditional `UPDATE ... RETURNING`.
  - `CoinsService.getWallet` and `ShopService.listItems` fetch balance and related rows in one nested `select`.

## Profiling with `PERF_LOG`

Setting `PERF_LOG=true` enables:

- `requestTimingMiddleware` (`src/common/middleware/request-timing.middleware.ts`): logs `<METHOD> <PATH> <STATUS> <DURATION>ms` (no query strings, request headers, or bodies).
- `PrismaService` query event logging (`src/prisma/prisma.service.ts`): logs `<DURATION>ms <PARAMETERIZED_SQL>` (never logs `event.params`).

Both loggers deliberately exclude headers, bodies, and query parameters so auth tokens and BYOK `X-LLM-Api-Key` headers cannot leak into logs.
