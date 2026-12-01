import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import { ApiException } from '../../common/exceptions/api.exception';
import { BaseUrlGuard, findCauseApiException } from './base-url.guard';
import {
  type GenerateJsonInput,
  type GenerateJsonResult,
  type LlmCallConfig,
  type LlmProvider,
  parseAndValidateJson,
} from './llm.types';

@Injectable()
export class OpenAiProvider implements LlmProvider {
  readonly name = 'openai' as const;
  private readonly logger = new Logger(OpenAiProvider.name);

  constructor(
    private readonly config: ConfigService,
    private readonly baseUrlGuard: BaseUrlGuard,
  ) {}

  protected createClient(cfg: LlmCallConfig, safeBaseUrl?: string): OpenAI {
    return new OpenAI({
      apiKey: cfg.apiKey,
      ...(safeBaseUrl ? { baseURL: safeBaseUrl } : {}),
      fetch: this.baseUrlGuard.getFetch(),
      timeout: cfg.timeoutMs,
      maxRetries: 1,
    });
  }

  async generateJson<T>(
    input: GenerateJsonInput<T>,
    cfg: LlmCallConfig,
  ): Promise<GenerateJsonResult<T>> {
    const safeBaseUrl = cfg.baseUrl
      ? await this.baseUrlGuard.assertSafe(cfg.baseUrl)
      : undefined;

    const providerLabel = safeBaseUrl ? 'openai-compatible' : 'openai';
    const client = this.createClient(cfg, safeBaseUrl);
    const start = Date.now();

    const systemContent =
      `${input.system}\n\n` +
      'Respond ONLY with a valid JSON object matching this JSON Schema (no markdown, no prose):\n' +
      JSON.stringify(input.jsonSchema);

    try {
      const response = await client.chat.completions.create({
        model: cfg.model,
        messages: [
          { role: 'system', content: systemContent },
          { role: 'user', content: input.user },
        ],
        response_format: { type: 'json_object' },
        ...(safeBaseUrl
          ? { max_tokens: input.maxOutputTokens }
          : { max_completion_tokens: input.maxOutputTokens }),
      });

      if (this.isPerfLogEnabled()) {
        const usage = response.usage;
        this.logger.log(
          `provider=${providerLabel} generateJson ${Date.now() - start}ms model=${cfg.model} ` +
            `promptTokens=${usage?.prompt_tokens ?? '?'} ` +
            `outputTokens=${usage?.completion_tokens ?? '?'}`,
        );
      }

      const choice = response.choices[0];
      if (
        choice?.message?.refusal ||
        choice?.finish_reason === 'content_filter'
      ) {
        throw new ApiException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_REFUSED',
          'AI model refused to answer this request',
        );
      }

      if (choice?.finish_reason === 'length') {
        throw new ApiException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_BAD_OUTPUT',
          'AI provider response was truncated',
        );
      }

      const data = parseAndValidateJson(choice?.message?.content, input.schema);
      return { data, model: cfg.model };
    } catch (error) {
      if (this.isPerfLogEnabled()) {
        this.logger.log(
          `provider=${providerLabel} generateJson failed after ${Date.now() - start}ms model=${cfg.model}`,
        );
      }
      throw this.mapError(error, providerLabel, cfg.model);
    }
  }

  async ping(cfg: LlmCallConfig): Promise<{ model: string }> {
    const safeBaseUrl = cfg.baseUrl
      ? await this.baseUrlGuard.assertSafe(cfg.baseUrl)
      : undefined;

    const providerLabel = safeBaseUrl ? 'openai-compatible' : 'openai';
    const client = this.createClient(cfg, safeBaseUrl);
    const start = Date.now();

    try {
      await client.chat.completions.create({
        model: cfg.model,
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        ...(safeBaseUrl ? { max_tokens: 8 } : { max_completion_tokens: 256 }),
      });

      if (this.isPerfLogEnabled()) {
        this.logger.log(
          `provider=${providerLabel} ping ${Date.now() - start}ms model=${cfg.model}`,
        );
      }

      return { model: cfg.model };
    } catch (error) {
      if (this.isPerfLogEnabled()) {
        this.logger.log(
          `provider=${providerLabel} ping failed after ${Date.now() - start}ms model=${cfg.model}`,
        );
      }
      throw this.mapError(error, providerLabel, cfg.model);
    }
  }

  private isPerfLogEnabled(): boolean {
    return this.config.get<boolean>('PERF_LOG', false);
  }

  private mapError(
    error: unknown,
    providerLabel: string,
    model: string,
  ): ApiException {
    if (error instanceof ApiException) return error;
    const causeApiException = findCauseApiException(error);
    if (causeApiException) return causeApiException;

    // Most specific SDK error classes first — never string-match error messages.
    if (error instanceof OpenAI.APIConnectionTimeoutError) {
      this.logger.warn(
        `provider=${providerLabel} request timed out (model=${model})`,
      );
      return new ApiException(
        HttpStatus.GATEWAY_TIMEOUT,
        'LLM_TIMEOUT',
        'AI provider request timed out',
      );
    }

    if (
      error instanceof OpenAI.AuthenticationError ||
      error instanceof OpenAI.PermissionDeniedError
    ) {
      this.logger.warn(
        `provider=${providerLabel} auth error (status=${error.status}, model=${model})`,
      );
      return new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'LLM_INVALID_API_KEY',
        'AI provider rejected the API key',
      );
    }

    if (error instanceof OpenAI.NotFoundError) {
      this.logger.warn(
        `provider=${providerLabel} model not found (status=404, model=${model})`,
      );
      return new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'LLM_MODEL_NOT_FOUND',
        'Selected AI model was not found by the provider',
      );
    }

    if (error instanceof OpenAI.RateLimitError) {
      this.logger.warn(
        `provider=${providerLabel} rate limited (status=429, model=${model})`,
      );
      return new ApiException(
        HttpStatus.TOO_MANY_REQUESTS,
        'LLM_RATE_LIMITED',
        'AI provider rate limit or quota exceeded',
      );
    }

    if (error instanceof OpenAI.BadRequestError) {
      this.logger.warn(
        `provider=${providerLabel} bad request (status=400, model=${model})`,
      );
      return new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'LLM_CONFIG_INVALID',
        'AI provider rejected the request parameters for this model',
      );
    }

    if (error instanceof OpenAI.APIError) {
      if (error.status === 408 || error.status === 504) {
        this.logger.warn(
          `provider=${providerLabel} upstream timeout (status=${error.status}, model=${model})`,
        );
        return new ApiException(
          HttpStatus.GATEWAY_TIMEOUT,
          'LLM_TIMEOUT',
          'AI provider request timed out',
        );
      }

      this.logger.error(
        `provider=${providerLabel} API error (status=${error.status ?? 'unknown'}, errorType=${error.name}, model=${model})`,
      );
      return new ApiException(
        HttpStatus.BAD_GATEWAY,
        'LLM_PROVIDER_ERROR',
        'AI provider returned an error',
      );
    }

    const errorType = error instanceof Error ? error.name : 'UnknownError';
    this.logger.error(
      `provider=${providerLabel} call failed (errorType=${errorType}, model=${model})`,
    );
    return new ApiException(
      HttpStatus.BAD_GATEWAY,
      'LLM_PROVIDER_ERROR',
      'AI provider request failed',
    );
  }
}
