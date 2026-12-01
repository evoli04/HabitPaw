import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiException } from '../../common/exceptions/api.exception';
import { AnthropicProvider } from './anthropic.provider';
import { GeminiProvider } from './gemini.provider';
import {
  type GenerateJsonInput,
  type GenerateJsonResult,
  isApiExceptionWithCode,
  type LlmCallConfig,
  type LlmConfig,
  type LlmProvider,
  type LlmProviderName,
} from './llm.types';
import { OpenAiProvider } from './openai.provider';

const DEFAULT_LLM_TIMEOUT_MS = 35_000;

@Injectable()
export class LlmProviderFactory {
  constructor(
    private readonly config: ConfigService,
    private readonly gemini: GeminiProvider,
    private readonly openai: OpenAiProvider,
    private readonly anthropic: AnthropicProvider,
  ) {}

  getProvider(provider: LlmProviderName): LlmProvider {
    switch (provider) {
      case 'gemini':
        return this.gemini;
      case 'openai':
      case 'openai-compatible':
        return this.openai;
      case 'anthropic':
        return this.anthropic;
      default:
        throw new ApiException(
          HttpStatus.BAD_REQUEST,
          'LLM_CONFIG_INVALID',
          'Unsupported LLM provider',
        );
    }
  }

  /**
   * Executes `generateJson` via the selected provider, retrying once on `LLM_BAD_OUTPUT`.
   */
  async generateJson<T>(
    input: GenerateJsonInput<T>,
    llmConfig: LlmConfig,
  ): Promise<GenerateJsonResult<T>> {
    const callConfig = this.buildCallConfig(llmConfig);
    const provider = this.getProvider(llmConfig.provider);

    try {
      return await provider.generateJson(input, callConfig);
    } catch (error) {
      if (isApiExceptionWithCode(error, 'LLM_BAD_OUTPUT')) {
        return await provider.generateJson(input, callConfig);
      }
      throw error;
    }
  }

  /** Executes a minimal `ping` call via the selected provider. */
  async ping(llmConfig: LlmConfig): Promise<{ model: string }> {
    const callConfig = this.buildCallConfig(llmConfig);
    const provider = this.getProvider(llmConfig.provider);
    return provider.ping(callConfig);
  }

  private buildCallConfig(llmConfig: LlmConfig): LlmCallConfig {
    const timeoutMs = this.config.get<number>(
      'LLM_TIMEOUT_MS',
      DEFAULT_LLM_TIMEOUT_MS,
    );

    if (llmConfig.provider === 'openai-compatible' && !llmConfig.baseUrl) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'LLM_CONFIG_INVALID',
        'X-LLM-Base-Url header is required for provider "openai-compatible"',
      );
    }

    return {
      apiKey: llmConfig.apiKey,
      model: llmConfig.model,
      ...(llmConfig.provider === 'openai-compatible'
        ? { baseUrl: llmConfig.baseUrl }
        : {}),
      timeoutMs,
    };
  }
}
