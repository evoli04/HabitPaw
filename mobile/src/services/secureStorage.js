import * as SecureStore from 'expo-secure-store';

export const STORAGE_KEYS = {
  ACCESS_TOKEN: 'habitpaw.accessToken',
  REFRESH_TOKEN: 'habitpaw.refreshToken',
  CACHED_USER: 'habitpaw.cachedUser',
  LLM_CONFIG: 'habitpaw.llmConfig',
};

export async function getAccessToken() {
  return SecureStore.getItemAsync(STORAGE_KEYS.ACCESS_TOKEN);
}

export async function getRefreshToken() {
  return SecureStore.getItemAsync(STORAGE_KEYS.REFRESH_TOKEN);
}

export async function getTokens() {
  const [accessToken, refreshToken] = await Promise.all([
    getAccessToken(),
    getRefreshToken(),
  ]);
  return { accessToken, refreshToken };
}

export async function setTokens({ accessToken, refreshToken }) {
  await Promise.all([
    accessToken
      ? SecureStore.setItemAsync(STORAGE_KEYS.ACCESS_TOKEN, accessToken)
      : SecureStore.deleteItemAsync(STORAGE_KEYS.ACCESS_TOKEN),
    refreshToken
      ? SecureStore.setItemAsync(STORAGE_KEYS.REFRESH_TOKEN, refreshToken)
      : SecureStore.deleteItemAsync(STORAGE_KEYS.REFRESH_TOKEN),
  ]);
}

export async function clearTokens() {
  await Promise.all([
    SecureStore.deleteItemAsync(STORAGE_KEYS.ACCESS_TOKEN),
    SecureStore.deleteItemAsync(STORAGE_KEYS.REFRESH_TOKEN),
    SecureStore.deleteItemAsync(STORAGE_KEYS.CACHED_USER),
  ]);
}

export async function getCachedUser() {
  const raw = await SecureStore.getItemAsync(STORAGE_KEYS.CACHED_USER);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && parsed.id ? parsed : null;
  } catch {
    return null;
  }
}

export async function setCachedUser(user) {
  if (!user || typeof user !== 'object' || !user.id) {
    await SecureStore.deleteItemAsync(STORAGE_KEYS.CACHED_USER);
    return;
  }
  await SecureStore.setItemAsync(STORAGE_KEYS.CACHED_USER, JSON.stringify(user));
}

export async function getLlmConfig() {
  const raw = await SecureStore.getItemAsync(STORAGE_KEYS.LLM_CONFIG);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      provider: typeof parsed.provider === 'string' ? parsed.provider : '',
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      model: typeof parsed.model === 'string' ? parsed.model : '',
      baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl : '',
    };
  } catch {
    return null;
  }
}

export async function setLlmConfig({ provider, apiKey, model = '', baseUrl = '' }) {
  const payload = {
    provider: provider?.trim() ?? '',
    apiKey: apiKey?.trim() ?? '',
    model: model?.trim() ?? '',
    baseUrl: baseUrl?.trim() ?? '',
  };
  await SecureStore.setItemAsync(STORAGE_KEYS.LLM_CONFIG, JSON.stringify(payload));
  return payload;
}

export async function clearLlmConfig() {
  await SecureStore.deleteItemAsync(STORAGE_KEYS.LLM_CONFIG);
}
