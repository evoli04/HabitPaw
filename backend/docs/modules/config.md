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
| `SMTP_HOST` | `string().allow('').optional()` |
| `SMTP_PORT` | `number().integer().min(1).max(65535).default(587)` |
| `SMTP_SECURE` | `bool().default(false)` |
| `SMTP_USER` | `string().allow('').optional()` |
| `SMTP_PASS` | `string().allow('').optional()` |
| `MAIL_FROM` | `string().min(1).required()` when `SMTP_HOST` is non-empty, else optional |
| `SWAGGER_ENABLED` | `bool().default(false)` |
| `PERF_LOG` | `bool().default(false)` |
| `ACCESS_LOG` | `bool().default(true)` in `production`, `false` otherwise |
| `LOG_FORMAT` | `string().valid('text','json').default('text')` |
| `MIN_APP_VERSION` | `string().pattern(/^\d+\.\d+\.\d+$/).default('1.0.0')` |
| `LATEST_APP_VERSION` | `string().pattern(/^\d+\.\d+\.\d+$/).default('1.0.0')` |
| `APP_UPDATE_URL` | `string().uri({ scheme: ['http', 'https'] }).default('https://semi-bicer.github.io/HabitPaw/#indir')` |
| `MAINTENANCE_MODE` | `bool().default(false)` |
| `MAINTENANCE_MESSAGE` | `string().allow('').optional()` |

## Access pattern

All modules (`main.ts`, `AppConfigService`, `AuthModule`, `JwtStrategy`, `AuthService`, `AuthThrottlerGuard`, `PrismaService`, `AiModule`, `MailService`) read configuration via Nest's injected `ConfigService`.
