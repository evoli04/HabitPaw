import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AiModule } from './ai/ai.module';
import { AppConfigModule } from './app-config/app-config.module';
import { AuthModule } from './auth/auth.module';
import { CoinsModule } from './coins/coins.module';
import { AppThrottlerGuard } from './common/guards/app-throttler.guard';
import { ApiExceptionFilter } from './common/filters/api-exception.filter';
import { HealthController } from './common/health/health.controller';
import { envValidationSchema } from './config/env.validation';
import { GamificationModule } from './gamification/gamification.module';
import { HabitsModule } from './habits/habits.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProgressModule } from './progress/progress.module';
import { ShopModule } from './shop/shop.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      validationSchema: envValidationSchema,
      isGlobal: true,
    }),
    // The ONLY ThrottlerModule registration (it is global; a second one
    // overrides this one). `default` applies app-wide via AppThrottlerGuard,
    // `ai` is enforced solely by AiThrottlerGuard on the AI endpoints.
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          { name: 'default', ttl: 60_000, limit: 120 },
          {
            name: 'ai',
            ttl: config.get<number>('AI_THROTTLE_TTL_MS', 3_600_000),
            limit: config.get<number>('AI_THROTTLE_LIMIT', 5),
          },
        ],
      }),
    }),
    PrismaModule,
    AppConfigModule,
    AuthModule,
    HabitsModule,
    AiModule,
    ProgressModule,
    CoinsModule,
    ShopModule,
    GamificationModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
    { provide: APP_GUARD, useClass: AppThrottlerGuard },
  ],
})
export class AppModule {}
