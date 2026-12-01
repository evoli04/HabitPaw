export const LLM_PROVIDERS = [
  {
    id: 'gemini',
    label: 'Gemini',
    defaultModel: 'gemini-3.5-flash',
    modelPlaceholder: 'gemini-3.5-flash',
    modelRequired: false,
    requiresBaseUrl: false,
  },
  {
    id: 'openai',
    label: 'OpenAI',
    defaultModel: '',
    modelPlaceholder: 'model id',
    modelRequired: true,
    requiresBaseUrl: false,
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    defaultModel: 'claude-opus-5-5',
    modelPlaceholder: 'claude-opus-5-5',
    modelRequired: false,
    requiresBaseUrl: false,
  },
  {
    id: 'openai-compatible',
    label: 'OpenAI uyumlu',
    defaultModel: '',
    modelPlaceholder: 'model id',
    modelRequired: true,
    requiresBaseUrl: true,
    baseUrlPlaceholder: 'https://openrouter.ai/api/v1',
  },
];

export const LLM_PROVIDER_MAP = Object.fromEntries(
  LLM_PROVIDERS.map((provider) => [provider.id, provider]),
);

export function getLlmProviderSpec(providerId) {
  return LLM_PROVIDER_MAP[providerId] ?? null;
}
