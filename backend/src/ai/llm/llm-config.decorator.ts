import {
  applyDecorators,
  createParamDecorator,
  ExecutionContext,
  HttpStatus,
} from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiException } from '../../common/exceptions/api.exception';
import {
  ANTHROPIC_DEFAULT_MODEL,
  DEFAULT_MODELS,
  GEMINI_DEFAULT_MODEL,
  LLM_PROVIDERS,
  type LlmConfig,
  type LlmProviderName,
} from './llm.types';

export const HEADER_LLM_PROVIDER = 'x-llm-provider';
export const HEADER_LLM_API_KEY = 'x-llm-api-key';
export const HEADER_LLM_MODEL = 'x-llm-model';
export const HEADER_LLM_BASE_URL = 'x-llm-base-url';

const MIN_API_KEY_LENGTH = 8;
const MAX_API_KEY_LENGTH = 512;
const MAX_MODEL_LENGTH = 200;

function readSingleHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): { value: string | undefined; invalid: boolean } {
  const raw = headers[name];
  if (raw === undefined) return { value: undefined, invalid: false };
  if (Array.isArray(raw)) return { value: undefined, invalid: true };
  if (typeof raw !== 'string') return { value: undefined, invalid: true };
  const trimmed = raw.trim();
  return { value: trimmed.length > 0 ? trimmed : undefined, invalid: false };
}

function isLlmProviderName(value: string): value is LlmProviderName {
  return (LLM_PROVIDERS as readonly string[]).includes(value);
}

/**
 * Parses and validates BYOK LLM headers from an incoming HTTP request.
 * Never includes the API key value in any error message.
 */
export function parseLlmConfigHeaders(
  headers: Record<string, string | string[] | undefined>,
): LlmConfig {
  const providerHeader = readSingleHeader(headers, HEADER_LLM_PROVIDER);
  const apiKeyHeader = readSingleHeader(headers, HEADER_LLM_API_KEY);
  const modelHeader = readSingleHeader(headers, HEADER_LLM_MODEL);
  const baseUrlHeader = readSingleHeader(headers, HEADER_LLM_BASE_URL);

  if (providerHeader.invalid || apiKeyHeader.invalid) {
    throw new ApiException(
      HttpStatus.BAD_REQUEST,
      'LLM_CONFIG_INVALID',
      'Duplicate or invalid LLM configuration headers',
    );
  }

  if (!providerHeader.value || !apiKeyHeader.value) {
    throw new ApiException(
      HttpStatus.BAD_REQUEST,
      'LLM_CONFIG_MISSING',
      'X-LLM-Provider and X-LLM-Api-Key headers are required',
    );
  }

  if (!isLlmProviderName(providerHeader.value)) {
    throw new ApiException(
      HttpStatus.BAD_REQUEST,
      'LLM_CONFIG_INVALID',
      `Unsupported LLM provider; expected one of: ${LLM_PROVIDERS.join(', ')}`,
    );
  }

  const provider: LlmProviderName = providerHeader.value;
  const apiKey = apiKeyHeader.value;

  if (
    apiKey.length < MIN_API_KEY_LENGTH ||
    apiKey.length > MAX_API_KEY_LENGTH
  ) {
    throw new ApiException(
      HttpStatus.BAD_REQUEST,
      'LLM_CONFIG_INVALID',
      `X-LLM-Api-Key must be between ${MIN_API_KEY_LENGTH} and ${MAX_API_KEY_LENGTH} characters`,
    );
  }

  if (modelHeader.invalid) {
    throw new ApiException(
      HttpStatus.BAD_REQUEST,
      'LLM_CONFIG_INVALID',
      'Duplicate or invalid X-LLM-Model header',
    );
  }

  const resolvedModel = modelHeader.value ?? DEFAULT_MODELS[provider];
  if (!resolvedModel) {
    throw new ApiException(
      HttpStatus.BAD_REQUEST,
      'LLM_CONFIG_INVALID',
      `X-LLM-Model header is required for provider "${provider}"`,
    );
  }

  if (resolvedModel.length > MAX_MODEL_LENGTH) {
    throw new ApiException(
      HttpStatus.BAD_REQUEST,
      'LLM_CONFIG_INVALID',
      `X-LLM-Model must be at most ${MAX_MODEL_LENGTH} characters`,
    );
  }

  if (baseUrlHeader.invalid) {
    throw new ApiException(
      HttpStatus.BAD_REQUEST,
      'LLM_CONFIG_INVALID',
      'Duplicate or invalid X-LLM-Base-Url header',
    );
  }

  let baseUrl: string | undefined;
  if (provider === 'openai-compatible') {
    if (!baseUrlHeader.value) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'LLM_CONFIG_INVALID',
        'X-LLM-Base-Url header is required for provider "openai-compatible"',
      );
    }
    baseUrl = baseUrlHeader.value;
  }

  return {
    provider,
    apiKey,
    model: resolvedModel,
    ...(baseUrl !== undefined ? { baseUrl } : {}),
  };
}

/** Extracts and validates BYOK LLM headers into a typed `LlmConfig`. */
export const LlmConfigHeader = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): LlmConfig => {
    const request = ctx.switchToHttp().getRequest<Request>();
    return parseLlmConfigHeaders(request.headers);
  },
);

/** Swagger documentation decorator for the BYOK X-LLM-* request headers. */
export function ApiLlmHeaders() {
  return applyDecorators(
    ApiHeader({
      name: 'X-LLM-Provider',
      required: true,
      description: 'LLM provider name',
      schema: {
        type: 'string',
        enum: [...LLM_PROVIDERS],
      },
    }),
    ApiHeader({
      name: 'X-LLM-Api-Key',
      required: true,
      description:
        'User-provided API key (8..512 chars, never stored or logged)',
      schema: {
        type: 'string',
        minLength: MIN_API_KEY_LENGTH,
        maxLength: MAX_API_KEY_LENGTH,
      },
    }),
    ApiHeader({
      name: 'X-LLM-Model',
      required: false,
      description: `Model ID (optional for gemini [default: ${GEMINI_DEFAULT_MODEL}] and anthropic [default: ${ANTHROPIC_DEFAULT_MODEL}]; required for openai and openai-compatible)`,
      schema: { type: 'string' },
    }),
    ApiHeader({
      name: 'X-LLM-Base-Url',
      required: false,
      description:
        'Base URL (required only for openai-compatible; must be HTTPS and pass SSRF validation)',
      schema: { type: 'string' },
    }),
  );
}
