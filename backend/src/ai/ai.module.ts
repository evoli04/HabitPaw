import { Module } from '@nestjs/common';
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
  imports: [HabitsModule],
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
