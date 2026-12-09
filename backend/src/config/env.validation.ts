import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('production', 'development', 'test').required(),
  HOST: Joi.string().default('0.0.0.0'),
  PORT: Joi.number().integer().min(1).max(65535).default(3000),
  DATABASE_URL: Joi.string().required(),
  JWT_SECRET: Joi.string().min(32).required(),
  JWT_ACCESS_TTL: Joi.string()
    .pattern(/^\d+[smhd]$/)
    .default('15m'),
  JWT_REFRESH_TTL_DAYS: Joi.number().integer().min(1).default(30),
  AUTH_THROTTLE_LIMIT: Joi.number().integer().min(1).default(10),
  AUTH_THROTTLE_TTL_MS: Joi.number().integer().min(1000).default(60000),
  AI_THROTTLE_LIMIT: Joi.number().integer().min(1).default(5),
  AI_THROTTLE_TTL_MS: Joi.number().integer().min(1000).default(3600000),
  LLM_TIMEOUT_MS: Joi.number().integer().min(1000).default(35000),
  LLM_ALLOW_PRIVATE_BASE_URL: Joi.bool()
    .default(false)
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.valid(false),
    }),
  CORS_ORIGINS: Joi.string().allow('').optional(),
  SMTP_HOST: Joi.string().allow('').optional(),
  SMTP_SECURE: Joi.bool().default(false),
  SMTP_PORT: Joi.number()
    .integer()
    .min(1)
    .max(65535)
    .when('SMTP_SECURE', {
      is: true,
      then: Joi.number().integer().min(1).max(65535).default(465),
      otherwise: Joi.number().integer().min(1).max(65535).default(587),
    }),
  SMTP_USER: Joi.string().allow('').optional(),
  SMTP_PASS: Joi.string().allow('').optional(),
  MAIL_FROM: Joi.string().when('SMTP_HOST', {
    is: Joi.string().min(1).required(),
    then: Joi.string().min(1).required(),
    otherwise: Joi.string().allow('').optional(),
  }),
  SWAGGER_ENABLED: Joi.bool().default(false),
  PERF_LOG: Joi.bool().default(false),
  ACCESS_LOG: Joi.bool().when('NODE_ENV', {
    is: 'production',
    then: Joi.bool().default(true),
    otherwise: Joi.bool().default(false),
  }),
  LOG_FORMAT: Joi.string().valid('text', 'json').default('text'),
  MIN_APP_VERSION: Joi.string()
    .pattern(/^\d+\.\d+\.\d+$/)
    .default('1.0.0'),
  LATEST_APP_VERSION: Joi.string()
    .pattern(/^\d+\.\d+\.\d+$/)
    .default('1.0.0'),
  APP_UPDATE_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .default('https://semi-bicer.github.io/HabitPaw/#indir'),
  MAINTENANCE_MODE: Joi.bool().default(false),
  MAINTENANCE_MESSAGE: Joi.string().allow('').optional(),
});
