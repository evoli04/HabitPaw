import { getLlmProviderSpec } from '../constants/llmProviders';
import { apiRequest } from './apiClient';
import { getLlmConfig } from './secureStorage';

export class AiNotConfiguredError extends Error {
  constructor(
    message = 'Öneri alabilmek için önce yapay zeka sağlayıcını ve API anahtarını ayarlamalısın.',
  ) {
    super(message);
    this.name = 'AiNotConfiguredError';
    this.code = 'LLM_NOT_CONFIGURED';
  }
}

function buildLlmHeaders(config) {
  const spec = getLlmProviderSpec(config?.provider);
  const apiKey = config?.apiKey?.trim() ?? '';
  const model = config?.model?.trim() ?? '';
  const baseUrl = config?.baseUrl?.trim() ?? '';

  if (!spec || !apiKey) {
    throw new AiNotConfiguredError();
  }
  if (spec.modelRequired && !model) {
    throw new AiNotConfiguredError(
      `${spec.label} için model kimliği zorunludur. Lütfen Yapay Zeka Ayarlarından model girin.`,
    );
  }
  if (spec.requiresBaseUrl && !baseUrl) {
    throw new AiNotConfiguredError(
      'OpenAI uyumlu sağlayıcı için Base URL zorunludur. Lütfen Yapay Zeka Ayarlarını tamamlayın.',
    );
  }

  const headers = {
    'X-LLM-Provider': spec.id,
    'X-LLM-Api-Key': apiKey,
  };
  if (model) {
    headers['X-LLM-Model'] = model;
  }
  if (spec.requiresBaseUrl && baseUrl) {
    headers['X-LLM-Base-Url'] = baseUrl;
  }
  return headers;
}

export async function suggestHabits(payload) {
  const config = await getLlmConfig();
  const headers = buildLlmHeaders(config);
  return apiRequest('/ai/habit-suggestions', {
    method: 'POST',
    body: payload,
    headers,
    timeout: 45_000,
  });
}

export async function testConnection(configOverride = null) {
  const config = configOverride ?? (await getLlmConfig());
  const headers = buildLlmHeaders(config);
  return apiRequest('/ai/test-connection', {
    method: 'POST',
    headers,
    timeout: 45_000,
  });
}

export const acceptHabitSuggestions = (recommendationId, indexes) =>
  apiRequest(`/ai/habit-suggestions/${encodeURIComponent(recommendationId)}/accept`, {
    method: 'POST',
    body: { indexes },
  });
