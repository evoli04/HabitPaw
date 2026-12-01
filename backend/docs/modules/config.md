# Module: config

`src/config/env.validation.ts` defines the Joi validation schema passed to `ConfigModule.forRoot()` in `AppModule`. Startup fails fast if any required variable is missing or invalid.

`.env` is loaded from `process.cwd()` (i.e. `backend/.env`). Template: `backend/.env.example`.

## Schema (`envValidationSchema`)

| Var | Joi rule |
|---|---|
| `NODE_ENV` | `string().valid('production','development','test').required()` |
| `HOST` | `string().default('0.0.0.0')` |
| `PORT` | `number().integer().min(1).max(65535).default(3000)` |
| `DATABASE_URL` | `string().required()` |
| `JWT_SECRET` | `string().min(32).required()` |
| `JWT_ACCESS_TTL` | `string().pattern(/^\d+[smhd]$/).default('15m')` |
| `JWT_REFRESH_TTL_DAYS` | `number().integer().min(1).default(30)` |
| `AUTH_THROTTLE_LIMIT` | `number().integer().min(1).default(10)` |
| `AUTH_THROTTLE_TTL_MS` | `number().integer().min(1000).default(60000)` |
| `AI_THROTTLE_LIMIT` | `number().integer().min(1).default(5)` |
| `AI_THROTTLE_TTL_MS` | `number().integer().min(1000).default(3600000)` |
| `LLM_TIMEOUT_MS` | `number().integer().min(1000).default(35000)` |
| `LLM_ALLOW_PRIVATE_BASE_URL` | `bool().default(false)` (`false` enforced when `NODE_ENV=production`) |
| `CORS_ORIGINS` | `string().allow('').optional()` (comma-separated allowlist; disabled when empty) |
| `SWAGGER_ENABLED` | `bool().default(false)` |
| `PERF_LOG` | `bool().default(false)` |

## Access pattern

All modules (`main.ts`, `AuthModule`, `JwtStrategy`, `AuthService`, `AuthThrottlerGuard`, `PrismaService`, `AiModule`) read configuration via Nest's injected `ConfigService`.
