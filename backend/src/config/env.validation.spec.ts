import { envValidationSchema } from './env.validation';

const BASE_ENV = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://habitpaw:secret@127.0.0.1:5432/habitpaw',
  JWT_SECRET: 'a'.repeat(32),
};

describe('envValidationSchema', () => {
  it('accepts valid production configuration with defaults', () => {
    const result = envValidationSchema.validate(BASE_ENV) as {
      error?: Error;
      value: Record<string, unknown>;
    };
    expect(result.error).toBeUndefined();
    expect(result.value).toMatchObject({
      NODE_ENV: 'production',
      JWT_ACCESS_TTL: '15m',
      LLM_ALLOW_PRIVATE_BASE_URL: false,
    });
  });

  it('rejects LLM_ALLOW_PRIVATE_BASE_URL=true when NODE_ENV=production', () => {
    const result = envValidationSchema.validate({
      ...BASE_ENV,
      LLM_ALLOW_PRIVATE_BASE_URL: true,
    });
    expect(result.error).toBeDefined();
    expect(result.error?.message).toContain('LLM_ALLOW_PRIVATE_BASE_URL');
  });

  it('allows LLM_ALLOW_PRIVATE_BASE_URL=true in development', () => {
    const result = envValidationSchema.validate({
      ...BASE_ENV,
      NODE_ENV: 'development',
      LLM_ALLOW_PRIVATE_BASE_URL: true,
    }) as { error?: Error; value: { LLM_ALLOW_PRIVATE_BASE_URL: boolean } };
    expect(result.error).toBeUndefined();
    expect(result.value.LLM_ALLOW_PRIVATE_BASE_URL).toBe(true);
  });

  it.each(['900', '15x', 'm15', '0', '-5m', ''])(
    'rejects invalid JWT_ACCESS_TTL format: %s',
    (ttl) => {
      const { error } = envValidationSchema.validate({
        ...BASE_ENV,
        JWT_ACCESS_TTL: ttl,
      });
      expect(error).toBeDefined();
    },
  );

  it.each(['30s', '15m', '2h', '7d'])(
    'accepts valid JWT_ACCESS_TTL format: %s',
    (ttl) => {
      const { error } = envValidationSchema.validate({
        ...BASE_ENV,
        JWT_ACCESS_TTL: ttl,
      });
      expect(error).toBeUndefined();
    },
  );

  it('accepts optional CORS_ORIGINS string including empty', () => {
    expect(
      envValidationSchema.validate({ ...BASE_ENV, CORS_ORIGINS: '' }).error,
    ).toBeUndefined();
    expect(
      envValidationSchema.validate({
        ...BASE_ENV,
        CORS_ORIGINS: 'https://app.example.com,https://admin.example.com',
      }).error,
    ).toBeUndefined();
  });

  it('requires MAIL_FROM when SMTP_HOST is set and defaults SMTP_PORT/SMTP_SECURE', () => {
    const missingFrom = envValidationSchema.validate({
      ...BASE_ENV,
      SMTP_HOST: 'smtp.example.com',
    });
    expect(missingFrom.error).toBeDefined();

    const validSmtp = envValidationSchema.validate({
      ...BASE_ENV,
      SMTP_HOST: 'smtp.example.com',
      MAIL_FROM: 'HabitPaw <no-reply@example.com>',
    }) as { error?: Error; value: Record<string, unknown> };
    expect(validSmtp.error).toBeUndefined();
    expect(validSmtp.value).toMatchObject({
      SMTP_PORT: 587,
      SMTP_SECURE: false,
      ACCESS_LOG: true,
      LOG_FORMAT: 'text',
    });
  });

  it('defaults SMTP_PORT to 465 when SMTP_SECURE=true, 587 otherwise, and preserves explicit SMTP_PORT', () => {
    const secureDefault = envValidationSchema.validate({
      ...BASE_ENV,
      SMTP_HOST: 'smtp.example.com',
      MAIL_FROM: 'HabitPaw <no-reply@example.com>',
      SMTP_SECURE: true,
    }) as { error?: Error; value: Record<string, unknown> };
    expect(secureDefault.error).toBeUndefined();
    expect(secureDefault.value.SMTP_SECURE).toBe(true);
    expect(secureDefault.value.SMTP_PORT).toBe(465);

    const secureStringDefault = envValidationSchema.validate({
      ...BASE_ENV,
      SMTP_HOST: 'smtp.example.com',
      MAIL_FROM: 'HabitPaw <no-reply@example.com>',
      SMTP_SECURE: 'true',
    }) as { error?: Error; value: Record<string, unknown> };
    expect(secureStringDefault.error).toBeUndefined();
    expect(secureStringDefault.value.SMTP_SECURE).toBe(true);
    expect(secureStringDefault.value.SMTP_PORT).toBe(465);

    const insecureDefault = envValidationSchema.validate({
      ...BASE_ENV,
      SMTP_HOST: 'smtp.example.com',
      MAIL_FROM: 'HabitPaw <no-reply@example.com>',
      SMTP_SECURE: false,
    }) as { error?: Error; value: Record<string, unknown> };
    expect(insecureDefault.error).toBeUndefined();
    expect(insecureDefault.value.SMTP_PORT).toBe(587);

    const explicitPort = envValidationSchema.validate({
      ...BASE_ENV,
      SMTP_HOST: 'smtp.example.com',
      MAIL_FROM: 'HabitPaw <no-reply@example.com>',
      SMTP_SECURE: true,
      SMTP_PORT: 587,
    }) as { error?: Error; value: Record<string, unknown> };
    expect(explicitPort.error).toBeUndefined();
    expect(explicitPort.value.SMTP_PORT).toBe(587);

    const explicitCustomPort = envValidationSchema.validate({
      ...BASE_ENV,
      SMTP_HOST: 'smtp.example.com',
      MAIL_FROM: 'HabitPaw <no-reply@example.com>',
      SMTP_SECURE: false,
      SMTP_PORT: 2525,
    }) as { error?: Error; value: Record<string, unknown> };
    expect(explicitCustomPort.error).toBeUndefined();
    expect(explicitCustomPort.value.SMTP_PORT).toBe(2525);
  });

  it('defaults ACCESS_LOG to true in production and false in development, and validates LOG_FORMAT', () => {
    const prod = envValidationSchema.validate(BASE_ENV) as {
      value: Record<string, unknown>;
    };
    expect(prod.value.ACCESS_LOG).toBe(true);

    const prodOff = envValidationSchema.validate({
      ...BASE_ENV,
      ACCESS_LOG: false,
      LOG_FORMAT: 'json',
    }) as { error?: Error; value: Record<string, unknown> };
    expect(prodOff.error).toBeUndefined();
    expect(prodOff.value.ACCESS_LOG).toBe(false);
    expect(prodOff.value.LOG_FORMAT).toBe('json');

    const dev = envValidationSchema.validate({
      ...BASE_ENV,
      NODE_ENV: 'development',
    }) as { value: Record<string, unknown> };
    expect(dev.value.ACCESS_LOG).toBe(false);

    const badFormat = envValidationSchema.validate({
      ...BASE_ENV,
      LOG_FORMAT: 'xml',
    });
    expect(badFormat.error).toBeDefined();
  });

  it('applies app-config defaults and rejects invalid semver versions', () => {
    const defaults = envValidationSchema.validate(BASE_ENV) as {
      error?: Error;
      value: Record<string, unknown>;
    };
    expect(defaults.error).toBeUndefined();
    expect(defaults.value).toMatchObject({
      MIN_APP_VERSION: '1.0.0',
      LATEST_APP_VERSION: '1.0.0',
      APP_UPDATE_URL: 'https://semi-bicer.github.io/HabitPaw/#indir',
      MAINTENANCE_MODE: false,
    });

    const validCustom = envValidationSchema.validate({
      ...BASE_ENV,
      MIN_APP_VERSION: '1.2.3',
      LATEST_APP_VERSION: '2.0.0',
      APP_UPDATE_URL: 'https://semi-bicer.github.io/HabitPaw/indir',
      MAINTENANCE_MODE: true,
      MAINTENANCE_MESSAGE: 'Bakım',
    }) as { error?: Error; value: Record<string, unknown> };
    expect(validCustom.error).toBeUndefined();

    for (const badVersion of ['1.0', 'v1.0.0', '1.0.0-beta', 'abc']) {
      expect(
        envValidationSchema.validate({
          ...BASE_ENV,
          MIN_APP_VERSION: badVersion,
        }).error,
      ).toBeDefined();
      expect(
        envValidationSchema.validate({
          ...BASE_ENV,
          LATEST_APP_VERSION: badVersion,
        }).error,
      ).toBeDefined();
    }
  });
});
