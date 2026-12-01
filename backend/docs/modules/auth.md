# Module: auth

`src/auth/` — self-hosted email + password authentication, HS256 JWT access tokens, rotating opaque refresh tokens with reuse detection, global `JwtAuthGuard`, and per-IP auth throttling.

## Files

| File | Role |
|---|---|
| `auth.module.ts` | registers `PassportModule`, `JwtModule.registerAsync` (HS256), `AuthController`, `AuthService`, `JwtStrategy`, `AuthThrottlerGuard`, and global `APP_GUARD` (`JwtAuthGuard`) |
| `auth.controller.ts` | `/api/auth/register`, `/api/auth/login`, `/api/auth/refresh`, `/api/auth/logout`, `/api/auth/me` |
| `auth.service.ts` | account creation, password verification, refresh token issuance/rotation/reuse detection, logout, `getMe` |
| `password.util.ts` | `node:crypto` `scrypt` hashing (`scrypt$16384$8$1$<saltBase64>$<hashBase64>`), `timingSafeEqual`, and `DUMMY_PASSWORD_HASH` for timing parity on unknown emails |
| `jwt-ttl.util.ts` | parses `JWT_ACCESS_TTL` (e.g. `15m`) into integer seconds |
| `strategies/jwt.strategy.ts` | Passport HS256 strategy reading `JWT_SECRET` via `ConfigService`; verifies `Profile` still exists in DB and attaches `{ id: payload.sub, email: payload.email }` to `request.user` |
| `guards/jwt-auth.guard.ts` | global guard extending `AuthGuard('jwt')`; skips routes marked `@Public()` |
| `guards/auth-throttler.guard.ts` | per-IP fixed-window limiter using `AUTH_THROTTLE_LIMIT` / `AUTH_THROTTLE_TTL_MS`; throws `ThrottlerException` (`429 THROTTLED`) |
| `validators/password.validator.ts` | `@IsValidPassword()` decorator enforcing 8–128 chars, non-blank, and non-common password rules |
| `dto/*.dto.ts` | validated request DTOs (`register`, `login`, `refresh`, `logout`) and Swagger response DTOs (`auth-response`) |

## Routes

All routes are under the global `/api` prefix.

| Method | Path | Auth | Throttled | Status / Response |
|---|---|---|---|---|
| `POST` | `/api/auth/register` | `@Public()` | yes | `201` `{ accessToken, refreshToken, expiresIn, user }` / `409 EMAIL_TAKEN` / `400 VALIDATION_FAILED` |
| `POST` | `/api/auth/login` | `@Public()` | yes | `200` `{ accessToken, refreshToken, expiresIn, user }` / `401 INVALID_CREDENTIALS` |
| `POST` | `/api/auth/refresh` | `@Public()` | yes | `200` `{ accessToken, refreshToken, expiresIn }` / `401 REFRESH_TOKEN_REUSED` / `401 INVALID_REFRESH_TOKEN` |
| `POST` | `/api/auth/logout` | `@Public()` | no | `204` (idempotent) |
| `GET` | `/api/auth/me` | Bearer JWT | no | `200` `{ id, email, name, coinBalance, createdAt }` |

## Security details

- **Password hashing:** `scrypt` (`N=16384, r=8, p=1`, 16-byte random salt, 64-byte derived key), compared with `timingSafeEqual`. Unknown emails still run one `scrypt` verification against `DUMMY_PASSWORD_HASH` and return the same `401 INVALID_CREDENTIALS` error message.
- **Refresh tokens:** 32 random bytes encoded as `base64url`, returned once to the client; only the SHA-256 hex digest is stored in `refresh_tokens`.
- **Rotation, reuse detection & cleanup:** `POST /api/auth/refresh` atomically revokes the presented token and creates a replacement inside a Prisma transaction. If an already-revoked token is presented (including under concurrent races), **all** active refresh tokens for that user are revoked and `401 REFRESH_TOKEN_REUSED` is returned. Both `login` and `refresh` prune that user's refresh tokens expired or revoked more than 7 days ago.
- **`request.user` compatibility:** `JwtStrategy.validate()` returns `AuthenticatedUser { id, email }`, matching `@CurrentUser()` across all domain controllers.
