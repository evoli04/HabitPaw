import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiError,
  FinishReason,
  GoogleGenAI,
  ThinkingLevel,
} from '@google/genai';
import { ApiException } from '../../common/exceptions/api.exception';
import {
  GEMINI_DEFAULT_MODEL,
  type GenerateJsonInput,
  type GenerateJsonResult,
  type LlmCallConfig,
  type LlmProvider,
  parseAndValidateJson,
} from './llm.types';

const GEMINI_DEFAULT_THINKING_LEVEL = ThinkingLevel.MINIMAL;

const REFUSAL_FINISH_REASONS = new Set<FinishReason>([
  FinishReason.SAFETY,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.BLOCKLIST,
  FinishReason.SPII,
  FinishReason.RECITATION,
]);

const GEMINI_INVALID_KEY_REASONS = new Set([
  'API_KEY_INVALID',
  'API_KEY_EXPIRED',
]);

/**
 * @google/genai, ApiError.message alanına Google'ın hata gövdesini JSON olarak koyar:
 * {"error":{"code":400,"status":"INVALID_ARGUMENT","details":[{"reason":"API_KEY_INVALID",...}]}}
 * Mesaj metni eşlenmez; yalnızca yapılandırılmış `details[].reason` okunur.
 */
export function geminiErrorReason(error: ApiError): string | undefined {
  try {
    const body: unknown = JSON.parse(error.message);
    const details = (body as { error?: { details?: unknown } })?.error?.details;
    if (!Array.isArray(details)) return undefined;
    for (const detail of details) {
      const reason = (detail as { reason?: unknown })?.reason;
      if (typeof reason === 'string') return reason;
    }
  } catch {
    // Gövde JSON değilse (ör. ağ katmanı hatası) reason bilinmiyor sayılır.
  }
  return undefined;
}

@Injectable()
export class GeminiProvider implements LlmProvider {
  readonly name = 'gemini' as const;
  private readonly logger = new Logger(GeminiProvider.name);

  constructor(private readonly config: ConfigService) {}

  protected createClient(cfg: LlmCallConfig): GoogleGenAI {
    return new GoogleGenAI({
      apiKey: cfg.apiKey,
      vertexai: false,
      httpOptions: { timeout: cfg.timeoutMs },
    });
  }

  async generateJson<T>(
    input: GenerateJsonInput<T>,
    cfg: LlmCallConfig,
  ): Promise<GenerateJsonResult<T>> {
    const client = this.createClient(cfg);
    const start = Date.now();
    const { controller, cleanup, isTimedOut } = createTimeoutController(
      cfg.timeoutMs,
    );

    try {
      const response = await client.models.generateContent({
        model: cfg.model,
        contents: input.user,
        config: {
          systemInstruction: input.system,
          responseMimeType: 'application/json',
          responseJsonSchema: input.jsonSchema,
          maxOutputTokens: input.maxOutputTokens,
          abortSignal: controller.signal,
          ...(cfg.model === GEMINI_DEFAULT_MODEL
            ? {
                thinkingConfig: {
                  thinkingLevel: GEMINI_DEFAULT_THINKING_LEVEL,
                },
              }
            : {}),
        },
      });

      if (this.isPerfLogEnabled()) {
        const usage = response.usageMetadata;
        this.logger.log(
          `provider=gemini generateJson ${Date.now() - start}ms model=${cfg.model} ` +
            `promptTokens=${usage?.promptTokenCount ?? '?'} ` +
            `outputTokens=${usage?.candidatesTokenCount ?? '?'} ` +
            `thoughtsTokens=${usage?.thoughtsTokenCount ?? 0}`,
        );
      }

      const finishReason = response.candidates?.[0]?.finishReason;
      if (
        response.promptFeedback?.blockReason ||
        (finishReason && REFUSAL_FINISH_REASONS.has(finishReason))
      ) {
        throw new ApiException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_REFUSED',
          'AI model refused to answer this request',
        );
      }

      const data = parseAndValidateJson(response.text, input.schema);
      return { data, model: cfg.model };
    } catch (error) {
      if (this.isPerfLogEnabled()) {
        this.logger.log(
          `provider=gemini generateJson failed after ${Date.now() - start}ms model=${cfg.model}`,
        );
      }
      throw this.mapError(error, isTimedOut(), cfg.model);
    } finally {
      cleanup();
    }
  }

  async ping(cfg: LlmCallConfig): Promise<{ model: string }> {
    const client = this.createClient(cfg);
    const start = Date.now();
    const { controller, cleanup, isTimedOut } = createTimeoutController(
      cfg.timeoutMs,
    );

    try {
      await client.models.generateContent({
        model: cfg.model,
        contents: 'Reply with OK.',
        config: {
          maxOutputTokens: 8,
          abortSignal: controller.signal,
          ...(cfg.model === GEMINI_DEFAULT_MODEL
            ? {
                thinkingConfig: {
                  thinkingLevel: GEMINI_DEFAULT_THINKING_LEVEL,
                },
              }
            : {}),
        },
      });

      if (this.isPerfLogEnabled()) {
        this.logger.log(
          `provider=gemini ping ${Date.now() - start}ms model=${cfg.model}`,
        );
      }

      return { model: cfg.model };
    } catch (error) {
      if (this.isPerfLogEnabled()) {
        this.logger.log(
          `provider=gemini ping failed after ${Date.now() - start}ms model=${cfg.model}`,
        );
      }
      throw this.mapError(error, isTimedOut(), cfg.model);
    } finally {
      cleanup();
    }
  }

  private isPerfLogEnabled(): boolean {
    return this.config.get<boolean>('PERF_LOG', false);
  }

  private mapError(
    error: unknown,
    timedOut: boolean,
    model: string,
  ): ApiException {
    if (error instanceof ApiException) return error;

    if (
      timedOut ||
      (error instanceof DOMException &&
        (error.name === 'AbortError' || error.name === 'TimeoutError'))
    ) {
      this.logger.warn(`Gemini request timed out (model=${model})`);
      return new ApiException(
        HttpStatus.GATEWAY_TIMEOUT,
        'LLM_TIMEOUT',
        'AI provider request timed out',
      );
    }

    if (error instanceof ApiError) {
      const status = error.status;
      // Google geçersiz anahtar için 401 değil 400 INVALID_ARGUMENT döner; ayrım
      // google.rpc.ErrorInfo içindeki yapılandırılmış `reason` alanından yapılır.
      const reason = status === 400 ? geminiErrorReason(error) : undefined;
      if (
        status === 401 ||
        status === 403 ||
        (reason !== undefined && GEMINI_INVALID_KEY_REASONS.has(reason))
      ) {
        this.logger.warn(
          `Gemini authentication/permission error (status=${status}, model=${model})`,
        );
        return new ApiException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_INVALID_API_KEY',
          'AI provider rejected the API key',
        );
      }

      if (status === 404) {
        this.logger.warn(`Gemini model not found (status=404, model=${model})`);
        return new ApiException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_MODEL_NOT_FOUND',
          'Selected AI model was not found by the provider',
        );
      }

      if (status === 429) {
        this.logger.warn(`Gemini rate limited (status=429, model=${model})`);
        return new ApiException(
          HttpStatus.TOO_MANY_REQUESTS,
          'LLM_RATE_LIMITED',
          'AI provider rate limit or quota exceeded',
        );
      }

      if (status === 400) {
        this.logger.warn(
          `Gemini rejected request parameters (status=400, reason=${reason ?? 'unknown'}, model=${model})`,
        );
        return new ApiException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_CONFIG_INVALID',
          'AI provider rejected the request parameters for this model',
        );
      }

      if (status === 408 || status === 504) {
        this.logger.warn(`Gemini timeout (status=${status}, model=${model})`);
        return new ApiException(
          HttpStatus.GATEWAY_TIMEOUT,
          'LLM_TIMEOUT',
          'AI provider request timed out',
        );
      }

      this.logger.error(`Gemini API error (status=${status}, model=${model})`);
      return new ApiException(
        HttpStatus.BAD_GATEWAY,
        'LLM_PROVIDER_ERROR',
        'AI provider returned an error',
      );
    }

    const errorType = error instanceof Error ? error.name : 'UnknownError';
    this.logger.error(
      `Gemini call failed (errorType=${errorType}, model=${model})`,
    );
    return new ApiException(
      HttpStatus.BAD_GATEWAY,
      'LLM_PROVIDER_ERROR',
      'AI provider request failed',
    );
  }
}

function createTimeoutController(timeoutMs: number): {
  controller: AbortController;
  cleanup: () => void;
  isTimedOut: () => boolean;
} {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }
  return {
    controller,
    cleanup: () => clearTimeout(timer),
    isTimedOut: () => timedOut,
  };
}
