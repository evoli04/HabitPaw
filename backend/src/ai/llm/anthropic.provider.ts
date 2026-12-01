import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic, { RetryableError } from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { ApiException } from '../../common/exceptions/api.exception';
import { BaseUrlGuard, findCauseApiException } from './base-url.guard';
import type {
  GenerateJsonInput,
  GenerateJsonResult,
  LlmCallConfig,
  LlmProvider,
} from './llm.types';

@Injectable()
export class AnthropicProvider implements LlmProvider {
  readonly name = 'anthropic' as const;
  private readonly logger = new Logger(AnthropicProvider.name);

  constructor(
    private readonly config: ConfigService,
    private readonly baseUrlGuard: BaseUrlGuard,
  ) {}

  protected createClient(cfg: LlmCallConfig): Anthropic {
    return new Anthropic({
      apiKey: cfg.apiKey,
      fetch: this.baseUrlGuard.getFetch(),
      timeout: cfg.timeoutMs,
      maxRetries: 1,
    });
  }

  async generateJson<T>(
    input: GenerateJsonInput<T>,
    cfg: LlmCallConfig,
  ): Promise<GenerateJsonResult<T>> {
    const client = this.createClient(cfg);
    const start = Date.now();

    try {
      const res = await client.messages.parse({
        model: cfg.model,
        max_tokens: input.maxOutputTokens,
        system: input.system,
        messages: [{ role: 'user', content: input.user }],
        output_config: {
          effort: 'low',
          format: zodOutputFormat(input.schema),
        },
      });

      if (this.isPerfLogEnabled()) {
        this.logger.log(
          `provider=anthropic generateJson ${Date.now() - start}ms model=${cfg.model} ` +
            `inputTokens=${res.usage?.input_tokens ?? '?'} ` +
            `outputTokens=${res.usage?.output_tokens ?? '?'}`,
        );
      }

      if (res.stop_reason === 'refusal') {
        throw new ApiException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_REFUSED',
          'AI model refused to answer this request',
        );
      }

      if (!res.parsed_output) {
        throw new ApiException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_BAD_OUTPUT',
          'AI provider response did not match the expected format',
        );
      }

      return { data: res.parsed_output, model: cfg.model };
    } catch (error) {
      if (this.isPerfLogEnabled()) {
        this.logger.log(
          `provider=anthropic generateJson failed after ${Date.now() - start}ms model=${cfg.model}`,
        );
      }
      throw this.mapError(error, cfg.model);
    }
  }

  async ping(cfg: LlmCallConfig): Promise<{ model: string }> {
    const client = this.createClient(cfg);
    const start = Date.now();

    try {
      await client.messages.create({
        model: cfg.model,
        max_tokens: 64,
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        output_config: { effort: 'low' },
      });

      if (this.isPerfLogEnabled()) {
        this.logger.log(
          `provider=anthropic ping ${Date.now() - start}ms model=${cfg.model}`,
        );
      }

      return { model: cfg.model };
    } catch (error) {
      if (this.isPerfLogEnabled()) {
        this.logger.log(
          `provider=anthropic ping failed after ${Date.now() - start}ms model=${cfg.model}`,
        );
      }
      throw this.mapError(error, cfg.model);
    }
  }

  private isPerfLogEnabled(): boolean {
    return this.config.get<boolean>('PERF_LOG', false);
  }

  private mapError(error: unknown, model: string): ApiException {
    if (error instanceof ApiException) return error;
    const causeApiException = findCauseApiException(error);
    if (causeApiException) return causeApiException;

    // Most specific SDK error classes first — never string-match error messages.
    if (
      error instanceof Anthropic.APIConnectionTimeoutError ||
      error instanceof Anthropic.RequestTimeoutError ||
      error instanceof Anthropic.GatewayTimeoutError
    ) {
      this.logger.warn(`provider=anthropic request timed out (model=${model})`);
      return new ApiException(
        HttpStatus.GATEWAY_TIMEOUT,
        'LLM_TIMEOUT',
        'AI provider request timed out',
      );
    }

    if (
      error instanceof Anthropic.AuthenticationError ||
      error instanceof Anthropic.PermissionDeniedError
    ) {
      this.logger.warn(
        `provider=anthropic auth error (status=${error.status}, model=${model})`,
      );
      return new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'LLM_INVALID_API_KEY',
        'AI provider rejected the API key',
      );
    }

    if (error instanceof Anthropic.NotFoundError) {
      this.logger.warn(
        `provider=anthropic model not found (status=404, model=${model})`,
      );
      return new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'LLM_MODEL_NOT_FOUND',
        'Selected AI model was not found by the provider',
      );
    }

    if (error instanceof Anthropic.RateLimitError) {
      this.logger.warn(
        `provider=anthropic rate limited (status=429, model=${model})`,
      );
      return new ApiException(
        HttpStatus.TOO_MANY_REQUESTS,
        'LLM_RATE_LIMITED',
        'AI provider rate limit or quota exceeded',
      );
    }

    if (error instanceof Anthropic.BadRequestError) {
      this.logger.warn(
        `provider=anthropic bad request (status=400, model=${model})`,
      );
      return new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'LLM_CONFIG_INVALID',
        'AI provider rejected the request parameters for this model',
      );
    }

    if (
      error instanceof Anthropic.APIConnectionError ||
      error instanceof Anthropic.APIError ||
      error instanceof RetryableError
    ) {
      const status: number | string =
        error instanceof Anthropic.APIError && typeof error.status === 'number'
          ? error.status
          : 'unknown';
      this.logger.error(
        `provider=anthropic API error (status=${status}, errorType=${error.name}, model=${model})`,
      );
      return new ApiException(
        HttpStatus.BAD_GATEWAY,
        'LLM_PROVIDER_ERROR',
        'AI provider returned an error',
      );
    }

    if (error instanceof Anthropic.AnthropicError) {
      this.logger.warn(
        `provider=anthropic structured output parse failure (model=${model})`,
      );
      return new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'LLM_BAD_OUTPUT',
        'AI provider response did not match the expected format',
      );
    }

    const errorType = error instanceof Error ? error.name : 'UnknownError';
    this.logger.error(
      `provider=anthropic call failed (errorType=${errorType}, model=${model})`,
    );
    return new ApiException(
      HttpStatus.BAD_GATEWAY,
      'LLM_PROVIDER_ERROR',
      'AI provider request failed',
    );
  }
}
