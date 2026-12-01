import { HttpStatus } from '@nestjs/common';
import { ApiException } from '../../common/exceptions/api.exception';
import {
  HEADER_LLM_API_KEY,
  HEADER_LLM_BASE_URL,
  HEADER_LLM_MODEL,
  HEADER_LLM_PROVIDER,
  parseLlmConfigHeaders,
} from './llm-config.decorator';
import { ANTHROPIC_DEFAULT_MODEL, GEMINI_DEFAULT_MODEL } from './llm.types';

function expectApiError(
  fn: () => unknown,
  status: number,
  code: string,
): ApiException {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(ApiException);
    const apiErr = error as ApiException;
    expect(apiErr.getStatus()).toBe(status);
    expect(apiErr.getResponse()).toMatchObject({ statusCode: status, code });
    return apiErr;
  }
  throw new Error(`Expected ApiException(${status}, ${code}) to be thrown`);
}

describe('parseLlmConfigHeaders', () => {
  const validKey = 'sk-test-1234567890abcdef';

  it('throws 400 LLM_CONFIG_MISSING when provider or api key is missing', () => {
    expectApiError(
      () => parseLlmConfigHeaders({}),
      HttpStatus.BAD_REQUEST,
      'LLM_CONFIG_MISSING',
    );
    expectApiError(
      () => parseLlmConfigHeaders({ [HEADER_LLM_PROVIDER]: 'gemini' }),
      HttpStatus.BAD_REQUEST,
      'LLM_CONFIG_MISSING',
    );
    expectApiError(
      () => parseLlmConfigHeaders({ [HEADER_LLM_API_KEY]: validKey }),
      HttpStatus.BAD_REQUEST,
      'LLM_CONFIG_MISSING',
    );
    expectApiError(
      () =>
        parseLlmConfigHeaders({
          [HEADER_LLM_PROVIDER]: 'gemini',
          [HEADER_LLM_API_KEY]: '   ',
        }),
      HttpStatus.BAD_REQUEST,
      'LLM_CONFIG_MISSING',
    );
  });

  it('throws 400 LLM_CONFIG_INVALID for unknown provider', () => {
    expectApiError(
      () =>
        parseLlmConfigHeaders({
          [HEADER_LLM_PROVIDER]: 'cohere',
          [HEADER_LLM_API_KEY]: validKey,
        }),
      HttpStatus.BAD_REQUEST,
      'LLM_CONFIG_INVALID',
    );
  });

  it('throws 400 LLM_CONFIG_INVALID for too-short or too-long API keys without echoing the key', () => {
    const shortKey = 'short77';
    const shortErr = expectApiError(
      () =>
        parseLlmConfigHeaders({
          [HEADER_LLM_PROVIDER]: 'gemini',
          [HEADER_LLM_API_KEY]: shortKey,
        }),
      HttpStatus.BAD_REQUEST,
      'LLM_CONFIG_INVALID',
    );
    expect(JSON.stringify(shortErr.getResponse())).not.toContain(shortKey);

    const longKey = 'k'.repeat(513);
    const longErr = expectApiError(
      () =>
        parseLlmConfigHeaders({
          [HEADER_LLM_PROVIDER]: 'gemini',
          [HEADER_LLM_API_KEY]: longKey,
        }),
      HttpStatus.BAD_REQUEST,
      'LLM_CONFIG_INVALID',
    );
    expect(JSON.stringify(longErr.getResponse())).not.toContain(longKey);
  });

  it('applies default models for gemini and anthropic when X-LLM-Model is omitted', () => {
    expect(
      parseLlmConfigHeaders({
        [HEADER_LLM_PROVIDER]: 'gemini',
        [HEADER_LLM_API_KEY]: validKey,
      }),
    ).toEqual({
      provider: 'gemini',
      apiKey: validKey,
      model: GEMINI_DEFAULT_MODEL,
    });

    expect(
      parseLlmConfigHeaders({
        [HEADER_LLM_PROVIDER]: 'anthropic',
        [HEADER_LLM_API_KEY]: validKey,
      }),
    ).toEqual({
      provider: 'anthropic',
      apiKey: validKey,
      model: ANTHROPIC_DEFAULT_MODEL,
    });
  });

  it('allows overriding model for gemini and anthropic', () => {
    expect(
      parseLlmConfigHeaders({
        [HEADER_LLM_PROVIDER]: 'anthropic',
        [HEADER_LLM_API_KEY]: validKey,
        [HEADER_LLM_MODEL]: 'claude-sonnet-5-5',
      }),
    ).toEqual({
      provider: 'anthropic',
      apiKey: validKey,
      model: 'claude-sonnet-5-5',
    });
  });

  it('requires X-LLM-Model for openai and openai-compatible', () => {
    expectApiError(
      () =>
        parseLlmConfigHeaders({
          [HEADER_LLM_PROVIDER]: 'openai',
          [HEADER_LLM_API_KEY]: validKey,
        }),
      HttpStatus.BAD_REQUEST,
      'LLM_CONFIG_INVALID',
    );

    expectApiError(
      () =>
        parseLlmConfigHeaders({
          [HEADER_LLM_PROVIDER]: 'openai-compatible',
          [HEADER_LLM_API_KEY]: validKey,
          [HEADER_LLM_BASE_URL]: 'https://openrouter.ai/api/v1',
        }),
      HttpStatus.BAD_REQUEST,
      'LLM_CONFIG_INVALID',
    );
  });

  it('requires X-LLM-Base-Url only for openai-compatible', () => {
    expectApiError(
      () =>
        parseLlmConfigHeaders({
          [HEADER_LLM_PROVIDER]: 'openai-compatible',
          [HEADER_LLM_API_KEY]: validKey,
          [HEADER_LLM_MODEL]: 'deepseek-chat',
        }),
      HttpStatus.BAD_REQUEST,
      'LLM_CONFIG_INVALID',
    );

    expect(
      parseLlmConfigHeaders({
        [HEADER_LLM_PROVIDER]: 'openai-compatible',
        [HEADER_LLM_API_KEY]: validKey,
        [HEADER_LLM_MODEL]: 'deepseek-chat',
        [HEADER_LLM_BASE_URL]: 'https://api.deepseek.com/v1',
      }),
    ).toEqual({
      provider: 'openai-compatible',
      apiKey: validKey,
      model: 'deepseek-chat',
      baseUrl: 'https://api.deepseek.com/v1',
    });

    // Ignored for non-compatible providers
    expect(
      parseLlmConfigHeaders({
        [HEADER_LLM_PROVIDER]: 'openai',
        [HEADER_LLM_API_KEY]: validKey,
        [HEADER_LLM_MODEL]: 'gpt-4o-mini',
        [HEADER_LLM_BASE_URL]: 'https://ignored.example/v1',
      }),
    ).toEqual({
      provider: 'openai',
      apiKey: validKey,
      model: 'gpt-4o-mini',
    });
  });

  it('rejects duplicate array headers', () => {
    expectApiError(
      () =>
        parseLlmConfigHeaders({
          [HEADER_LLM_PROVIDER]: ['gemini', 'openai'],
          [HEADER_LLM_API_KEY]: validKey,
        }),
      HttpStatus.BAD_REQUEST,
      'LLM_CONFIG_INVALID',
    );
  });
});
