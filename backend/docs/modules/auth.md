# Module: auth

`src/auth/` — self-hosted email + password authentication, HS256 JWT access tokens, rotating opaque refresh tokens with reuse detection, global `JwtAuthGuard`, and per-IP auth throttling.

## Files

| File | Role |
|---|---|
| `auth.module.ts` | registers `MailModule`, `PassportModule`, `JwtModule.registerAsync` (HS256), `AuthController`, `AuthService`, `JwtStrategy`, `AuthThrottlerGuard`, `LoginAttemptTracker`, `LoginAttemptGuard`, and global `APP_GUARD` (`JwtAuthGuard`) |
| `auth.controller.ts` | `/api/auth/register`, `/login`, `/refresh`, `/logout`, `/forgot-password`, `/reset-password`, `/me`, `/me/export`, `/change-password` |
| `auth.service.ts` | account creation, password verification, refresh token issuance/rotation/reuse detection, profile updates, password change/reset, data export, account deletion |
| `login-attempt.tracker.ts` | in-memory per-normalized-email failed-login counter (10 failures in 15m → `429 TOO_MANY_ATTEMPTS` + `Retry-After`) |
| `guards/login-attempt.guard.ts` | route guard on `POST /api/auth/login` enforcing `LoginAttemptTracker` lockout |
| `password.util.ts` | `node:crypto` `scrypt` hashing (`scrypt$16384$8$1$<saltBase64>$<hashBase64>`), `timingSafeEqual`, and `DUMMY_PASSWORD_HASH` for timing parity on unknown emails |
| `jwt-ttl.util.ts` | parses `JWT_ACCESS_TTL` (e.g. `15m`) into integer seconds |
| `strategies/jwt.strategy.ts` | Passport HS256 strategy reading `JWT_SECRET` via `ConfigService`; verifies `Profile` still exists in DB and attaches `{ id: payload.sub, email: payload.email }` to `request.user` |
| `guards/jwt-auth.guard.ts` | global guard extending `AuthGuard('jwt')`; skips routes marked `@Public()` |
| `guards/auth-throttler.guard.ts` | per-IP fixed-window limiter using `AUTH_THROTTLE_LIMIT` / `AUTH_THROTTLE_TTL_MS`; throws `ThrottlerException` (`429 THROTTLED`) |
| `validators/password.validator.ts` | `@IsValidPassword()` decorator enforcing 8–128 chars, non-blank, and non-common password rules |
| `dto/*.dto.ts` | validated request DTOs (`register`, `login`, `refresh`, `logout`, `update-me`, `change-password`, `delete-account`, `forgot-password`, `reset-password`) and Swagger response DTOs (`auth-response`, `export-data`) |

## Routes

All routes are under the global `/api` prefix.

| Method | Path | Auth | Throttled | Status / Response |
|---|---|---|---|---|
| `POST` | `/api/auth/register` | `@Public()` | yes | `201` `{ accessToken, refreshToken, expiresIn, user }` / `409 EMAIL_TAKEN` / `400 VALIDATION_FAILED` |
| `POST` | `/api/auth/login` | `@Public()` | yes | `200` `{ accessToken, refreshToken, expiresIn, user }` / `401 INVALID_CREDENTIALS` |
| `POST` | `/api/auth/refresh` | `@Public()` | yes | `200` `{ accessToken, refreshToken, expiresIn }` / `401 REFRESH_TOKEN_REUSED` / `401 INVALID_REFRESH_TOKEN` |
| `POST` | `/api/auth/logout` | `@Public()` | no | `204` (idempotent) |
| `POST` | `/api/auth/forgot-password` | `@Public()` | yes | `202` `{ sent: true }` / `503 PASSWORD_RESET_UNAVAILABLE` (prod without SMTP) |
| `POST` | `/api/auth/reset-password` | `@Public()` | yes | `204` / `400 INVALID_RESET_CODE` |
| `GET` | `/api/auth/me` | Bearer JWT | no | `200` `{ id, email, name, coinBalance, createdAt }` |
| `PATCH` | `/api/auth/me` | Bearer JWT | no | `200` `{ id, email, name, coinBalance, createdAt }` |
| `DELETE` | `/api/auth/me` | Bearer JWT | no | `204` (verifies `password`, cascades all user data) / `401 INVALID_CREDENTIALS` |
| `GET` | `/api/auth/me/export` | Bearer JWT | no | `200` JSON export (`profile`, `habits`, `completions`, `coinTransactions`, `purchases`, `aiRecommendations`) |
| `POST` | `/api/auth/change-password` | Bearer JWT | no | `200` new `{ accessToken, refreshToken, expiresIn, user }`, revokes all prior refresh tokens / `401 INVALID_CREDENTIALS` |

## Security details

- **Password hashing:** `scrypt` (`N=16384, r=8, p=1`, 16-byte random salt, 64-byte derived key), compared with `timingSafeEqual`. Unknown emails still run one `scrypt` verification against `DUMMY_PASSWORD_HASH` and return the same `401 INVALID_CREDENTIALS` error message.
- **Refresh tokens:** 32 random bytes encoded as `base64url`, returned once to the client; only the SHA-256 hex digest is stored in `refresh_tokens`.
- **Rotation, reuse detection & cleanup:** `POST /api/auth/refresh` atomically revokes the presented token with `revokeReason: 'rotated'` and creates a replacement inside a Prisma transaction. Reuse detection (revoking all active sessions with `revokeReason: 'reuse_detected'` and returning `401 REFRESH_TOKEN_REUSED`) triggers **only** when a `rotated` token is presented again; presenting a `logout`-revoked token returns `401 INVALID_REFRESH_TOKEN` without revoking other sessions. `logout`, `change-password`, and `reset-password` record `logout`, `password_change`, and `reset` reasons respectively. Both `login` and `refresh` prune that user's refresh tokens expired or revoked more than 7 days ago.
- **Per-account login lockout:** `POST /api/auth/login` tracks failed attempts per normalized email (10 failures within 15 minutes → `429 TOO_MANY_ATTEMPTS` + `Retry-After`), applied identically to existing and unknown emails, and resets on successful login.
- **Password reset codes:** `POST /api/auth/forgot-password` generates a 6-digit `crypto.randomInt` code stored as `sha256(userId + ':' + code)` in `password_reset_codes` (15-minute TTL, 60-second per-user cooldown, invalidating older active codes). `POST /api/auth/reset-password` checks codes with `timingSafeEqual`, increments `attempts` on mismatch (locking out after 5 wrong attempts), updates `passwordHash`, and revokes all active refresh tokens.
- **`request.user` compatibility:** `JwtStrategy.validate()` returns `AuthenticatedUser { id, email }`, matching `@CurrentUser()` across all domain controllers.
