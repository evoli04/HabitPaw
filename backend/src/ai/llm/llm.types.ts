import { HttpStatus } from '@nestjs/common';
import type { z } from 'zod';
import { ApiException } from '../../common/exceptions/api.exception';

export const LLM_PROVIDERS = [
  'gemini',
  'openai',
  'anthropic',
  'openai-compatible',
] as const;

export type LlmProviderName = (typeof LLM_PROVIDERS)[number];

export const GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash';
export const ANTHROPIC_DEFAULT_MODEL = 'claude-opus-5-5';

export const DEFAULT_MODELS: Partial<Record<LlmProviderName, string>> = {
  gemini: GEMINI_DEFAULT_MODEL,
  anthropic: ANTHROPIC_DEFAULT_MODEL,
};

export interface LlmConfig {
  provider: LlmProviderName;
  apiKey: string;
  model: string;
  baseUrl?: string;
}

export interface LlmCallConfig {
  apiKey: string;
  model: string;
  baseUrl?: string;
  timeoutMs: number;
}

export interface GenerateJsonInput<T> {
  system: string;
  user: string;
  schema: z.ZodType<T>;
  jsonSchema: Record<string, unknown>;
  maxOutputTokens: number;
}

export interface GenerateJsonResult<T> {
  data: T;
  model: string;
}

export interface LlmProvider {
  readonly name: LlmProviderName;
  generateJson<T>(
    input: GenerateJsonInput<T>,
    cfg: LlmCallConfig,
  ): Promise<GenerateJsonResult<T>>;
  ping(cfg: LlmCallConfig): Promise<{ model: string }>;
}

/** Strips optional Markdown ```json ... ``` fences that some models emit. */
export function stripCodeFence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith('```')) return trimmed;
  return trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/, '')
    .trim();
}

/** Parses raw LLM text as JSON and validates it against a Zod schema. */
export function parseAndValidateJson<T>(
  rawText: string | null | undefined,
  schema: z.ZodType<T>,
): T {
  if (!rawText || !rawText.trim()) {
    throw new ApiException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'LLM_BAD_OUTPUT',
      'AI provider returned an empty response',
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripCodeFence(rawText));
  } catch {
    throw new ApiException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'LLM_BAD_OUTPUT',
      'AI provider returned invalid JSON',
    );
  }

  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw new ApiException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'LLM_BAD_OUTPUT',
      'AI provider response did not match the expected format',
    );
  }

  return result.data;
}

export function isApiExceptionWithCode(
  error: unknown,
  code: string,
): error is ApiException {
  if (!(error instanceof ApiException)) return false;
  const response = error.getResponse();
  return (
    typeof response === 'object' &&
    response !== null &&
    (response as { code?: unknown }).code === code
  );
}
