import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { AiThrottlerGuard } from './guards/ai-throttler.guard';
import { HabitsModule } from '../habits/habits.module';
import { BaseUrlGuard } from './llm/base-url.guard';
import { GeminiProvider } from './llm/gemini.provider';
import { OpenAiProvider } from './llm/openai.provider';
import { AnthropicProvider } from './llm/anthropic.provider';
import { LlmProviderFactory } from './llm/llm-provider.factory';

@Module({
  imports: [
    HabitsModule,
    // Throttling for AI endpoints that call external LLM providers.
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            name: 'ai',
            ttl: config.get<number>('AI_THROTTLE_TTL_MS', 3_600_000),
            limit: config.get<number>('AI_THROTTLE_LIMIT', 5),
          },
        ],
      }),
    }),
  ],
  controllers: [AiController],
  providers: [
    AiThrottlerGuard,
    BaseUrlGuard,
    GeminiProvider,
    OpenAiProvider,
    AnthropicProvider,
    LlmProviderFactory,
    AiService,
  ],
  exports: [LlmProviderFactory],
})
export class AiModule {}
