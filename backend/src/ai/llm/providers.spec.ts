import { HttpStatus, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import {
  ApiError as GeminiApiError,
  FinishReason,
  type GoogleGenAI,
  ThinkingLevel,
} from '@google/genai';
import OpenAI from 'openai';
import { z } from 'zod';
import { ApiException } from '../../common/exceptions/api.exception';
import { AnthropicProvider } from './anthropic.provider';
import { BaseUrlGuard, noRedirectFetch } from './base-url.guard';
import { GeminiProvider } from './gemini.provider';
import { LlmProviderFactory } from './llm-provider.factory';
import {
  ANTHROPIC_DEFAULT_MODEL,
  GEMINI_DEFAULT_MODEL,
  type GenerateJsonInput,
  type LlmCallConfig,
} from './llm.types';
import { OpenAiProvider } from './openai.provider';

const SAMPLE_SCHEMA = z.object({ ok: z.boolean() });
const SAMPLE_INPUT: GenerateJsonInput<z.infer<typeof SAMPLE_SCHEMA>> = {
  system: 'Return JSON',
  user: 'Say ok',
  schema: SAMPLE_SCHEMA,
  jsonSchema: {
    type: 'object',
    properties: { ok: { type: 'boolean' } },
    required: ['ok'],
  },
  maxOutputTokens: 1000,
};

const SECRET_KEY = 'sk-super-secret-byok-key-99999999';

function createConfigService(
  overrides: Record<string, unknown> = {},
): ConfigService {
  const values: Record<string, unknown> = {
    LLM_TIMEOUT_MS: 35_000,
    LLM_ALLOW_PRIVATE_BASE_URL: false,
    PERF_LOG: false,
    ...overrides,
  };
  return {
    get: jest.fn((key: string, defaultValue?: unknown) =>
      key in values ? values[key] : defaultValue,
    ),
  } as unknown as ConfigService;
}

async function expectApiException(
  promise: Promise<unknown>,
  expectedStatus: number,
  expectedCode: string,
): Promise<ApiException> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ApiException);
    const apiErr = error as ApiException;
    expect(apiErr.getStatus()).toBe(expectedStatus);
    expect(apiErr.getStatus()).not.toBe(HttpStatus.UNAUTHORIZED);
    expect(apiErr.getResponse()).toMatchObject({
      statusCode: expectedStatus,
      code: expectedCode,
    });
    return apiErr;
  }
  throw new Error(
    `Expected ApiException(${expectedStatus}, ${expectedCode}) to be thrown`,
  );
}

class TestableGeminiProvider extends GeminiProvider {
  public mockGenerateContent = jest.fn();
  public lastClientCfg?: LlmCallConfig;

  protected override createClient(cfg: LlmCallConfig): GoogleGenAI {
    this.lastClientCfg = cfg;
    return {
      models: {
        generateContent: this.mockGenerateContent,
      },
    } as unknown as GoogleGenAI;
  }
}

class TestableOpenAiProvider extends OpenAiProvider {
  public mockCreate = jest.fn();
  public lastSafeBaseUrl?: string;

  protected override createClient(
    _cfg: LlmCallConfig,
    safeBaseUrl?: string,
  ): OpenAI {
    this.lastSafeBaseUrl = safeBaseUrl;
    return {
      chat: {
        completions: {
          create: this.mockCreate,
        },
      },
    } as unknown as OpenAI;
  }
}

class TestableAnthropicProvider extends AnthropicProvider {
  public mockParse = jest.fn();
  public mockCreate = jest.fn();

  protected override createClient(): Anthropic {
    return {
      messages: {
        parse: this.mockParse,
        create: this.mockCreate,
      },
    } as unknown as Anthropic;
  }
}

describe('LLM Providers', () => {
  let logSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    logSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('GeminiProvider', () => {
    let provider: TestableGeminiProvider;

    beforeEach(() => {
      provider = new TestableGeminiProvider(createConfigService());
    });

    it('uses MINIMAL thinkingLevel only for the default Gemini model and parses JSON', async () => {
      provider.mockGenerateContent.mockResolvedValue({
        text: '{"ok": true}',
        candidates: [{ finishReason: FinishReason.STOP }],
      });

      const res = await provider.generateJson(SAMPLE_INPUT, {
        apiKey: SECRET_KEY,
        model: GEMINI_DEFAULT_MODEL,
        timeoutMs: 35_000,
      });

      expect(res).toEqual({ data: { ok: true }, model: GEMINI_DEFAULT_MODEL });
      const firstCalls = provider.mockGenerateContent.mock.calls as Array<
        [{ config: Record<string, unknown> }]
      >;
      const callArg = firstCalls[0][0];
      expect(callArg.config.thinkingConfig).toEqual({
        thinkingLevel: ThinkingLevel.MINIMAL,
      });
      expect(callArg.config.responseMimeType).toBe('application/json');
      expect(callArg.config.responseJsonSchema).toEqual(
        SAMPLE_INPUT.jsonSchema,
      );

      // Non-default model omits thinkingConfig
      provider.mockGenerateContent.mockClear();
      await provider.generateJson(SAMPLE_INPUT, {
        apiKey: SECRET_KEY,
        model: 'gemini-2.5-pro',
        timeoutMs: 35_000,
      });
      const secondCalls = provider.mockGenerateContent.mock.calls as Array<
        [{ config: Record<string, unknown> }]
      >;
      const secondCallArg = secondCalls[0][0];
      expect(secondCallArg.config.thinkingConfig).toBeUndefined();
    });

    it('maps Gemini SDK ApiError classes and timeouts without ever returning 401 or leaking the key', async () => {
      const cfg: LlmCallConfig = {
        apiKey: SECRET_KEY,
        model: GEMINI_DEFAULT_MODEL,
        timeoutMs: 35_000,
      };

      const cases: Array<[unknown, number, string]> = [
        [
          new GeminiApiError({
            status: 401,
            message: `Invalid key ${SECRET_KEY}`,
          }),
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_INVALID_API_KEY',
        ],
        [
          new GeminiApiError({
            status: 403,
            message: `Forbidden key ${SECRET_KEY}`,
          }),
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_INVALID_API_KEY',
        ],
        [
          // Google'ın geçersiz anahtar için gerçek yanıtı: 400 + ErrorInfo.reason
          new GeminiApiError({
            status: 400,
            message: JSON.stringify({
              error: {
                code: 400,
                message: `API key not valid ${SECRET_KEY}`,
                status: 'INVALID_ARGUMENT',
                details: [
                  {
                    '@type': 'type.googleapis.com/google.rpc.ErrorInfo',
                    reason: 'API_KEY_INVALID',
                    domain: 'googleapis.com',
                  },
                ],
              },
            }),
          }),
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_INVALID_API_KEY',
        ],
        [
          new GeminiApiError({
            status: 400,
            message: JSON.stringify({
              error: { code: 400, status: 'INVALID_ARGUMENT', message: 'bad' },
            }),
          }),
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_CONFIG_INVALID',
        ],
        [
          new GeminiApiError({ status: 400, message: 'not json' }),
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_CONFIG_INVALID',
        ],
        [
          new GeminiApiError({ status: 404, message: 'Model not found' }),
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_MODEL_NOT_FOUND',
        ],
        [
          new GeminiApiError({ status: 429, message: 'Quota exceeded' }),
          HttpStatus.TOO_MANY_REQUESTS,
          'LLM_RATE_LIMITED',
        ],
        [
          new GeminiApiError({ status: 500, message: 'Server error' }),
          HttpStatus.BAD_GATEWAY,
          'LLM_PROVIDER_ERROR',
        ],
        [
          new DOMException('The operation was aborted', 'AbortError'),
          HttpStatus.GATEWAY_TIMEOUT,
          'LLM_TIMEOUT',
        ],
      ];

      for (const [sdkError, expectedStatus, expectedCode] of cases) {
        provider.mockGenerateContent.mockRejectedValueOnce(sdkError);
        const err = await expectApiException(
          provider.generateJson(SAMPLE_INPUT, cfg),
          expectedStatus,
          expectedCode,
        );
        expect(JSON.stringify(err.getResponse())).not.toContain(SECRET_KEY);
      }

      // Verify logs never contain the secret key
      for (const spy of [logSpy, warnSpy, errorSpy]) {
        expect(JSON.stringify(spy.mock.calls)).not.toContain(SECRET_KEY);
      }
    });

    it('maps safety refusal to 422 LLM_REFUSED and malformed JSON to 422 LLM_BAD_OUTPUT', async () => {
      const cfg: LlmCallConfig = {
        apiKey: SECRET_KEY,
        model: GEMINI_DEFAULT_MODEL,
        timeoutMs: 35_000,
      };

      provider.mockGenerateContent.mockResolvedValueOnce({
        text: '',
        candidates: [{ finishReason: FinishReason.SAFETY }],
      });
      await expectApiException(
        provider.generateJson(SAMPLE_INPUT, cfg),
        HttpStatus.UNPROCESSABLE_ENTITY,
        'LLM_REFUSED',
      );

      provider.mockGenerateContent.mockResolvedValueOnce({
        text: 'not valid json',
        candidates: [{ finishReason: FinishReason.STOP }],
      });
      await expectApiException(
        provider.generateJson(SAMPLE_INPUT, cfg),
        HttpStatus.UNPROCESSABLE_ENTITY,
        'LLM_BAD_OUTPUT',
      );
    });
  });

  describe('OpenAiProvider', () => {
    let provider: TestableOpenAiProvider;
    let baseUrlGuard: BaseUrlGuard;

    beforeEach(() => {
      const config = createConfigService();
      baseUrlGuard = new BaseUrlGuard(config);
      provider = new TestableOpenAiProvider(config, baseUrlGuard);
    });

    it('sends json_object response_format and zod-validates output', async () => {
      provider.mockCreate.mockResolvedValue({
        choices: [
          {
            finish_reason: 'stop',
            message: { content: '```json\n{"ok": true}\n```', refusal: null },
          },
        ],
      });

      const res = await provider.generateJson(SAMPLE_INPUT, {
        apiKey: SECRET_KEY,
        model: 'gpt-4o-mini',
        timeoutMs: 35_000,
      });

      expect(res).toEqual({ data: { ok: true }, model: 'gpt-4o-mini' });
      const createCalls = provider.mockCreate.mock.calls as Array<
        [Record<string, unknown>]
      >;
      const callArg = createCalls[0][0];
      expect(callArg.response_format).toEqual({ type: 'json_object' });
      expect(callArg.max_completion_tokens).toBe(SAMPLE_INPUT.maxOutputTokens);
      expect(callArg).not.toHaveProperty('max_tokens');
    });

    it('uses max_completion_tokens for official openai and max_tokens for openai-compatible in generateJson and ping', async () => {
      jest
        .spyOn(baseUrlGuard, 'assertSafe')
        .mockResolvedValue('https://openrouter.ai/api/v1');

      // Official openai ping uses generous max_completion_tokens and ignores finish_reason/content
      provider.mockCreate.mockResolvedValueOnce({
        choices: [
          {
            finish_reason: 'length',
            message: { content: '', refusal: null },
          },
        ],
      });
      const officialPing = await provider.ping({
        apiKey: SECRET_KEY,
        model: 'o3-mini',
        timeoutMs: 35_000,
      });
      expect(officialPing).toEqual({ model: 'o3-mini' });
      const officialPingArg = (
        provider.mockCreate.mock.calls as Array<[Record<string, unknown>]>
      )[0][0];
      expect(officialPingArg.max_completion_tokens).toBe(256);
      expect(officialPingArg).not.toHaveProperty('max_tokens');

      // openai-compatible generateJson uses max_tokens
      provider.mockCreate.mockClear();
      provider.mockCreate.mockResolvedValueOnce({
        choices: [
          {
            finish_reason: 'stop',
            message: { content: '{"ok": true}', refusal: null },
          },
        ],
      });
      const compatJson = await provider.generateJson(SAMPLE_INPUT, {
        apiKey: SECRET_KEY,
        model: 'deepseek/deepseek-chat',
        baseUrl: 'https://openrouter.ai/api/v1',
        timeoutMs: 35_000,
      });
      expect(compatJson).toEqual({
        data: { ok: true },
        model: 'deepseek/deepseek-chat',
      });
      const compatJsonArg = (
        provider.mockCreate.mock.calls as Array<[Record<string, unknown>]>
      )[0][0];
      expect(compatJsonArg.max_tokens).toBe(SAMPLE_INPUT.maxOutputTokens);
      expect(compatJsonArg).not.toHaveProperty('max_completion_tokens');

      // openai-compatible ping uses max_tokens
      provider.mockCreate.mockClear();
      provider.mockCreate.mockResolvedValueOnce({ choices: [] });
      const compatPing = await provider.ping({
        apiKey: SECRET_KEY,
        model: 'deepseek/deepseek-chat',
        baseUrl: 'https://openrouter.ai/api/v1',
        timeoutMs: 35_000,
      });
      expect(compatPing).toEqual({ model: 'deepseek/deepseek-chat' });
      const compatPingArg = (
        provider.mockCreate.mock.calls as Array<[Record<string, unknown>]>
      )[0][0];
      expect(compatPingArg.max_tokens).toBe(8);
      expect(compatPingArg).not.toHaveProperty('max_completion_tokens');
    });

    it('enforces SSRF guard for openai-compatible base URLs before any request', async () => {
      await expectApiException(
        provider.generateJson(SAMPLE_INPUT, {
          apiKey: SECRET_KEY,
          model: 'llama-3',
          baseUrl: 'https://169.254.169.254/v1',
          timeoutMs: 35_000,
        }),
        HttpStatus.BAD_REQUEST,
        'LLM_BASE_URL_FORBIDDEN',
      );
      expect(provider.mockCreate).not.toHaveBeenCalled();
    });

    it('configures custom noRedirectFetch with redirect: "error"', async () => {
      const fetchSpy = jest
        .spyOn(global, 'fetch')
        .mockResolvedValue(new Response('{}', { status: 200 }));

      await noRedirectFetch('https://api.example.com/v1/chat/completions', {
        method: 'POST',
      });

      expect(fetchSpy).toHaveBeenCalledWith(
        'https://api.example.com/v1/chat/completions',
        expect.objectContaining({ method: 'POST', redirect: 'error' }),
      );
    });

    it('maps OpenAI SDK error classes (most specific first) and scrubs API key', async () => {
      const headers = new Headers();
      const cfg: LlmCallConfig = {
        apiKey: SECRET_KEY,
        model: 'gpt-4o-mini',
        timeoutMs: 35_000,
      };

      const cases: Array<[unknown, number, string]> = [
        [
          new OpenAI.AuthenticationError(
            401,
            { error: { message: `Incorrect API key provided: ${SECRET_KEY}` } },
            `Incorrect API key provided: ${SECRET_KEY}`,
            headers,
          ),
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_INVALID_API_KEY',
        ],
        [
          new OpenAI.PermissionDeniedError(
            403,
            {},
            `Forbidden ${SECRET_KEY}`,
            headers,
          ),
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_INVALID_API_KEY',
        ],
        [
          new OpenAI.NotFoundError(404, {}, 'Model not found', headers),
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_MODEL_NOT_FOUND',
        ],
        [
          new OpenAI.RateLimitError(429, {}, 'Rate limit', headers),
          HttpStatus.TOO_MANY_REQUESTS,
          'LLM_RATE_LIMITED',
        ],
        [
          new OpenAI.BadRequestError(
            400,
            {
              error: {
                message: `Unsupported parameter max_tokens for key ${SECRET_KEY}`,
              },
            },
            `Unsupported parameter max_tokens for key ${SECRET_KEY}`,
            headers,
          ),
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_CONFIG_INVALID',
        ],
        [
          new OpenAI.APIConnectionTimeoutError({ message: 'Timed out' }),
          HttpStatus.GATEWAY_TIMEOUT,
          'LLM_TIMEOUT',
        ],
        [
          new OpenAI.APIConnectionError({ message: 'ECONNREFUSED' }),
          HttpStatus.BAD_GATEWAY,
          'LLM_PROVIDER_ERROR',
        ],
        [
          new OpenAI.InternalServerError(500, {}, 'Internal', headers),
          HttpStatus.BAD_GATEWAY,
          'LLM_PROVIDER_ERROR',
        ],
      ];

      for (const [sdkError, expectedStatus, expectedCode] of cases) {
        provider.mockCreate.mockRejectedValueOnce(sdkError);
        const err = await expectApiException(
          provider.generateJson(SAMPLE_INPUT, cfg),
          expectedStatus,
          expectedCode,
        );
        const serialized = JSON.stringify(err.getResponse());
        expect(serialized).not.toContain(SECRET_KEY);
        expect(serialized).not.toContain('Unsupported parameter');
      }
    });

    it('maps choice.message.refusal and finish_reason="length" appropriately', async () => {
      provider.mockCreate.mockResolvedValueOnce({
        choices: [
          {
            finish_reason: 'stop',
            message: { content: null, refusal: 'I cannot comply' },
          },
        ],
      });

      await expectApiException(
        provider.generateJson(SAMPLE_INPUT, {
          apiKey: SECRET_KEY,
          model: 'gpt-4o-mini',
          timeoutMs: 35_000,
        }),
        HttpStatus.UNPROCESSABLE_ENTITY,
        'LLM_REFUSED',
      );

      provider.mockCreate.mockResolvedValueOnce({
        choices: [
          {
            finish_reason: 'length',
            message: { content: '{"ok":', refusal: null },
          },
        ],
      });

      await expectApiException(
        provider.generateJson(SAMPLE_INPUT, {
          apiKey: SECRET_KEY,
          model: 'gpt-4o-mini',
          timeoutMs: 35_000,
        }),
        HttpStatus.UNPROCESSABLE_ENTITY,
        'LLM_BAD_OUTPUT',
      );
    });
  });

  describe('AnthropicProvider', () => {
    let provider: TestableAnthropicProvider;

    beforeEach(() => {
      const config = createConfigService();
      provider = new TestableAnthropicProvider(
        config,
        new BaseUrlGuard(config),
      );
    });

    it('uses messages.parse with zodOutputFormat and omits forbidden parameters', async () => {
      provider.mockParse.mockResolvedValue({
        stop_reason: 'end_turn',
        parsed_output: { ok: true },
        model: ANTHROPIC_DEFAULT_MODEL,
        usage: { input_tokens: 10, output_tokens: 5 },
      });

      const res = await provider.generateJson(SAMPLE_INPUT, {
        apiKey: SECRET_KEY,
        model: ANTHROPIC_DEFAULT_MODEL,
        timeoutMs: 35_000,
      });

      expect(res).toEqual({
        data: { ok: true },
        model: ANTHROPIC_DEFAULT_MODEL,
      });

      const parseCalls = provider.mockParse.mock.calls as Array<
        [Record<string, unknown>]
      >;
      const callArg = parseCalls[0][0];
      expect(callArg.model).toBe(ANTHROPIC_DEFAULT_MODEL);
      expect(callArg.max_tokens).toBe(SAMPLE_INPUT.maxOutputTokens);
      expect(callArg.system).toBe(SAMPLE_INPUT.system);
      expect(callArg.messages).toEqual([
        { role: 'user', content: SAMPLE_INPUT.user },
      ]);
      const outputConfig = callArg.output_config as {
        effort?: string;
        format?: { type?: string };
      };
      expect(outputConfig.effort).toBe('low');
      expect(outputConfig.format?.type).toBe('json_schema');
      // Contract strictly forbids these parameters on current Claude models
      expect(callArg).not.toHaveProperty('temperature');
      expect(callArg).not.toHaveProperty('top_p');
      expect(callArg).not.toHaveProperty('top_k');
      expect(callArg).not.toHaveProperty('thinking');
      expect(callArg).not.toHaveProperty('budget_tokens');
    });

    it('pings with output_config effort low, max_tokens 64, and no thinking/temperature params', async () => {
      provider.mockCreate.mockResolvedValue({
        id: 'msg_1',
        content: [{ type: 'text', text: 'OK' }],
      });

      const res = await provider.ping({
        apiKey: SECRET_KEY,
        model: ANTHROPIC_DEFAULT_MODEL,
        timeoutMs: 35_000,
      });

      expect(res).toEqual({ model: ANTHROPIC_DEFAULT_MODEL });
      const createCalls = provider.mockCreate.mock.calls as Array<
        [Record<string, unknown>]
      >;
      const callArg = createCalls[0][0];
      expect(callArg.model).toBe(ANTHROPIC_DEFAULT_MODEL);
      expect(callArg.max_tokens).toBe(64);
      expect(callArg.output_config).toEqual({ effort: 'low' });
      expect(callArg).not.toHaveProperty('temperature');
      expect(callArg).not.toHaveProperty('top_p');
      expect(callArg).not.toHaveProperty('top_k');
      expect(callArg).not.toHaveProperty('thinking');
      expect(callArg).not.toHaveProperty('budget_tokens');
    });

    it('maps stop_reason="refusal" to 422 LLM_REFUSED and null parsed_output to 422 LLM_BAD_OUTPUT', async () => {
      const cfg: LlmCallConfig = {
        apiKey: SECRET_KEY,
        model: ANTHROPIC_DEFAULT_MODEL,
        timeoutMs: 35_000,
      };

      provider.mockParse.mockResolvedValueOnce({
        stop_reason: 'refusal',
        parsed_output: null,
      });
      await expectApiException(
        provider.generateJson(SAMPLE_INPUT, cfg),
        HttpStatus.UNPROCESSABLE_ENTITY,
        'LLM_REFUSED',
      );

      provider.mockParse.mockResolvedValueOnce({
        stop_reason: 'end_turn',
        parsed_output: null,
      });
      await expectApiException(
        provider.generateJson(SAMPLE_INPUT, cfg),
        HttpStatus.UNPROCESSABLE_ENTITY,
        'LLM_BAD_OUTPUT',
      );
    });

    it('maps Anthropic SDK error classes (most specific first) and scrubs API key', async () => {
      const headers = new Headers();
      const cfg: LlmCallConfig = {
        apiKey: SECRET_KEY,
        model: ANTHROPIC_DEFAULT_MODEL,
        timeoutMs: 35_000,
      };

      const cases: Array<[unknown, number, string]> = [
        [
          new Anthropic.AuthenticationError(
            401,
            { error: { message: `Invalid x-api-key ${SECRET_KEY}` } },
            `Invalid x-api-key ${SECRET_KEY}`,
            headers,
          ),
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_INVALID_API_KEY',
        ],
        [
          new Anthropic.PermissionDeniedError(
            403,
            {},
            `Forbidden ${SECRET_KEY}`,
            headers,
          ),
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_INVALID_API_KEY',
        ],
        [
          new Anthropic.NotFoundError(404, {}, 'Model not found', headers),
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_MODEL_NOT_FOUND',
        ],
        [
          new Anthropic.RateLimitError(429, {}, 'Rate limited', headers),
          HttpStatus.TOO_MANY_REQUESTS,
          'LLM_RATE_LIMITED',
        ],
        [
          new Anthropic.BadRequestError(
            400,
            {
              error: {
                message: `Invalid request parameter for key ${SECRET_KEY}`,
              },
            },
            `Invalid request parameter for key ${SECRET_KEY}`,
            headers,
          ),
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_CONFIG_INVALID',
        ],
        [
          new Anthropic.APIConnectionTimeoutError({ message: 'Timeout' }),
          HttpStatus.GATEWAY_TIMEOUT,
          'LLM_TIMEOUT',
        ],
        [
          new Anthropic.APIConnectionError({ message: 'Connection reset' }),
          HttpStatus.BAD_GATEWAY,
          'LLM_PROVIDER_ERROR',
        ],
        [
          new Anthropic.InternalServerError(500, {}, 'Internal error', headers),
          HttpStatus.BAD_GATEWAY,
          'LLM_PROVIDER_ERROR',
        ],
        [
          new Anthropic.AnthropicError('Failed to parse structured output'),
          HttpStatus.UNPROCESSABLE_ENTITY,
          'LLM_BAD_OUTPUT',
        ],
      ];

      for (const [sdkError, expectedStatus, expectedCode] of cases) {
        provider.mockParse.mockRejectedValueOnce(sdkError);
        const err = await expectApiException(
          provider.generateJson(SAMPLE_INPUT, cfg),
          expectedStatus,
          expectedCode,
        );
        const serialized = JSON.stringify(err.getResponse());
        expect(serialized).not.toContain(SECRET_KEY);
        expect(serialized).not.toContain('Invalid request parameter');
      }
    });
  });

  describe('LlmProviderFactory', () => {
    it('routes each provider name and retries once on LLM_BAD_OUTPUT', async () => {
      const config = createConfigService();
      const baseUrlGuard = new BaseUrlGuard(config);
      const gemini = new TestableGeminiProvider(config);
      const openai = new TestableOpenAiProvider(config, baseUrlGuard);
      const anthropic = new TestableAnthropicProvider(config, baseUrlGuard);
      const factory = new LlmProviderFactory(config, gemini, openai, anthropic);

      expect(factory.getProvider('gemini')).toBe(gemini);
      expect(factory.getProvider('openai')).toBe(openai);
      expect(factory.getProvider('openai-compatible')).toBe(openai);
      expect(factory.getProvider('anthropic')).toBe(anthropic);

      // Retries once on LLM_BAD_OUTPUT and succeeds on 2nd attempt
      gemini.mockGenerateContent
        .mockResolvedValueOnce({ text: 'invalid json', candidates: [] })
        .mockResolvedValueOnce({ text: '{"ok": true}', candidates: [] });

      const res = await factory.generateJson(SAMPLE_INPUT, {
        provider: 'gemini',
        apiKey: SECRET_KEY,
        model: GEMINI_DEFAULT_MODEL,
      });
      expect(res).toEqual({ data: { ok: true }, model: GEMINI_DEFAULT_MODEL });
      expect(gemini.mockGenerateContent).toHaveBeenCalledTimes(2);

      // Does not retry more than once
      gemini.mockGenerateContent.mockReset();
      gemini.mockGenerateContent.mockResolvedValue({
        text: 'still bad',
        candidates: [],
      });
      await expectApiException(
        factory.generateJson(SAMPLE_INPUT, {
          provider: 'gemini',
          apiKey: SECRET_KEY,
          model: GEMINI_DEFAULT_MODEL,
        }),
        HttpStatus.UNPROCESSABLE_ENTITY,
        'LLM_BAD_OUTPUT',
      );
      expect(gemini.mockGenerateContent).toHaveBeenCalledTimes(2);

      // Does NOT retry on LLM_INVALID_API_KEY
      gemini.mockGenerateContent.mockReset();
      gemini.mockGenerateContent.mockRejectedValue(
        new GeminiApiError({ status: 401, message: 'Bad key' }),
      );
      await expectApiException(
        factory.generateJson(SAMPLE_INPUT, {
          provider: 'gemini',
          apiKey: SECRET_KEY,
          model: GEMINI_DEFAULT_MODEL,
        }),
        HttpStatus.UNPROCESSABLE_ENTITY,
        'LLM_INVALID_API_KEY',
      );
      expect(gemini.mockGenerateContent).toHaveBeenCalledTimes(1);
    });

    it('unwraps SSRF ApiException from connect-time DNS rebinding cause in OpenAI and Anthropic', async () => {
      const ssrfErr = new ApiException(
        HttpStatus.BAD_REQUEST,
        'LLM_BASE_URL_FORBIDDEN',
        'Base URL resolves to a forbidden IP address',
      );
      const fetchErr = new TypeError('fetch failed', { cause: ssrfErr });

      const config = createConfigService();
      const baseUrlGuard = new BaseUrlGuard(config);
      const openai = new TestableOpenAiProvider(config, baseUrlGuard);
      openai.mockCreate.mockRejectedValueOnce(
        new OpenAI.APIConnectionError({ cause: fetchErr }),
      );
      await expectApiException(
        openai.generateJson(SAMPLE_INPUT, {
          apiKey: SECRET_KEY,
          model: 'gpt-4o-mini',
          timeoutMs: 35_000,
        }),
        HttpStatus.BAD_REQUEST,
        'LLM_BASE_URL_FORBIDDEN',
      );

      const anthropic = new TestableAnthropicProvider(config, baseUrlGuard);
      anthropic.mockParse.mockRejectedValueOnce(
        new Anthropic.APIConnectionError({ cause: fetchErr }),
      );
      await expectApiException(
        anthropic.generateJson(SAMPLE_INPUT, {
          apiKey: SECRET_KEY,
          model: ANTHROPIC_DEFAULT_MODEL,
          timeoutMs: 35_000,
        }),
        HttpStatus.BAD_REQUEST,
        'LLM_BASE_URL_FORBIDDEN',
      );
    });

    it('passes BaseUrlGuard fetch to real OpenAI and Anthropic client constructors', async () => {
      const config = createConfigService();
      const baseUrlGuard = new BaseUrlGuard(config);
      const getFetchSpy = jest.spyOn(baseUrlGuard, 'getFetch');

      const realOpenAi = new (class extends OpenAiProvider {
        exposeCreateClient() {
          return this.createClient(
            { apiKey: SECRET_KEY, model: 'gpt-4o-mini', timeoutMs: 35_000 },
            'https://openrouter.ai/api/v1',
          );
        }
      })(config, baseUrlGuard);
      realOpenAi.exposeCreateClient();

      const realAnthropic = new (class extends AnthropicProvider {
        exposeCreateClient() {
          return this.createClient({
            apiKey: SECRET_KEY,
            model: ANTHROPIC_DEFAULT_MODEL,
            timeoutMs: 35_000,
          });
        }
      })(config, baseUrlGuard);
      realAnthropic.exposeCreateClient();

      expect(getFetchSpy).toHaveBeenCalledTimes(2);
      await baseUrlGuard.onModuleDestroy();
    });
  });
});
