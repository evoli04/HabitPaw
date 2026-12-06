import NetInfo from '@react-native-community/netinfo';
import { emitAuthInvalidated, emitTokensUpdated } from './authEvents';
import { getErrorMessageForCode } from './errorMessages';
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  setTokens,
} from './secureStorage';

const rawBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
const normalizedBaseUrl = rawBaseUrl?.replace(/\/+$/, '');
const apiBaseUrl = normalizedBaseUrl
  ? /\/api$/i.test(normalizedBaseUrl)
    ? normalizedBaseUrl
    : `${normalizedBaseUrl}/api`
  : null;
const DEFAULT_TIMEOUT = 15_000;

export const apiConfigError = !apiBaseUrl
  ? 'API adresi tanımlı değil. .env dosyasına EXPO_PUBLIC_API_BASE_URL değerini ekleyin.'
  : null;

export class ApiError extends Error {
  constructor(message, { kind = 'backend', status = null, code = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.code = code;
  }
}

function extractMessage(payload, fallback) {
  if (Array.isArray(payload?.message)) return payload.message.join('\n');
  if (typeof payload?.message === 'string' && payload.message.trim()) return payload.message;
  return fallback;
}

function getDeviceTimeZone() {
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof timeZone === 'string' && timeZone.trim() ? timeZone.trim() : 'UTC';
  } catch {
    return 'UTC';
  }
}

function buildApiError(status, payload, { isAuthFailure = false } = {}) {
  const code = typeof payload?.code === 'string' ? payload.code : null;
  const isServerError = typeof status === 'number' && status >= 500;
  const fallback =
    (status === 400 || status === 401 || status === 403) && isAuthFailure
      ? 'Oturumunuzun süresi doldu. Lütfen yeniden giriş yapın.'
      : isServerError
        ? `Sunucuya ulaşılamıyor veya geçici bir sunucu hatası oluştu (HTTP ${status}). Lütfen biraz sonra tekrar deneyin.`
        : status === 429
          ? 'Çok fazla istek gönderdiniz. Lütfen biraz bekleyip tekrar deneyin.'
          : `İşlem tamamlanamadı (HTTP ${status}).`;
  const mapped = getErrorMessageForCode(code);
  const message = mapped ?? (isServerError ? fallback : extractMessage(payload, fallback));
  const kind = isAuthFailure
    ? 'authentication'
    : isServerError
      ? 'server'
      : 'backend';
  return new ApiError(message, {
    kind,
    status,
    code,
  });
}

async function isDeviceExplicitlyOffline() {
  try {
    const state = await NetInfo.fetch();
    return state?.isConnected === false;
  } catch {
    return false;
  }
}

function isAbortOrTimeoutError(error, signal) {
  if (signal?.aborted) return true;
  const message = typeof error?.message === 'string' ? error.message : '';
  const causeName = typeof error?.cause?.name === 'string' ? error.cause.name : '';
  return (
    error?.name === 'AbortError' ||
    causeName === 'AbortError' ||
    /\babort(ed)?\b/i.test(message)
  );
}

async function performFetch(path, options, accessToken) {
  if (await isDeviceExplicitlyOffline()) {
    throw new ApiError(
      'Sunucuya ulaşılamadı. İnternet bağlantınızı ve API adresini kontrol edin.',
      { kind: 'network' },
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeout ?? DEFAULT_TIMEOUT);
  const serializedBody = options.body !== undefined ? JSON.stringify(options.body) : undefined;

  try {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const response = await fetch(`${apiBaseUrl}${normalizedPath}`, {
      method: options.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Timezone': getDeviceTimeZone(),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...options.headers,
      },
      body: serializedBody,
      signal: controller.signal,
    });

    if (response.status === 204) {
      return { ok: true, status: 204, payload: null };
    }

    const responseText = await response.text();
    let payload = null;
    if (responseText) {
      try {
        payload = JSON.parse(responseText);
      } catch {
        payload = responseText;
      }
    }

    return { ok: response.ok, status: response.status, payload };
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (isAbortOrTimeoutError(error, controller.signal)) {
      throw new ApiError(
        'İstek zaman aşımına uğradı. Lütfen bağlantınızı kontrol edip tekrar deneyin.',
        { kind: 'timeout' },
      );
    }
    // In SDK 56+, globalThis.fetch (expo/fetch) rejects with FetchError rather than TypeError
    // on network failures; any rejection before obtaining an HTTP response is a network failure.
    throw new ApiError(
      'Sunucuya ulaşılamadı. İnternet bağlantınızı ve API adresini kontrol edin.',
      { kind: 'network' },
    );
  } finally {
    clearTimeout(timeout);
  }
}

let refreshPromise = null;
let authEpoch = 0;

export function bumpAuthEpoch() {
  authEpoch += 1;
}

async function refreshAccessToken(failedToken) {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const epoch = authEpoch;
    const currentAccessToken = await getAccessToken();
    if (currentAccessToken && failedToken && currentAccessToken !== failedToken) {
      return { accessToken: currentAccessToken, error: null };
    }

    const refreshToken = await getRefreshToken();
    if (!refreshToken) {
      if (authEpoch === epoch) {
        await clearTokens();
        emitAuthInvalidated();
      }
      return {
        accessToken: null,
        error: buildApiError(401, { code: 'UNAUTHORIZED' }, { isAuthFailure: true }),
      };
    }

    try {
      const result = await performFetch(
        '/auth/refresh',
        { method: 'POST', body: { refreshToken } },
        null,
      );

      if (authEpoch !== epoch) {
        return {
          accessToken: null,
          error: buildApiError(401, null, { isAuthFailure: true }),
        };
      }

      if (result.status === 400 || result.status === 401 || result.status === 403) {
        await clearTokens();
        emitAuthInvalidated();
        return {
          accessToken: null,
          error: buildApiError(result.status, result.payload, { isAuthFailure: true }),
        };
      }

      if (!result.ok) {
        return {
          accessToken: null,
          error: buildApiError(result.status, result.payload),
        };
      }

      if (!result.payload?.accessToken || !result.payload?.refreshToken) {
        return {
          accessToken: null,
          error: new ApiError(
            'Sunucudan geçersiz yanıt alındı. Lütfen bağlantınızı kontrol edip tekrar deneyin.',
            { kind: 'server', status: result.status },
          ),
        };
      }

      const nextTokens = {
        accessToken: result.payload.accessToken,
        refreshToken: result.payload.refreshToken,
      };
      await setTokens(nextTokens);
      emitTokensUpdated(nextTokens);
      return { accessToken: nextTokens.accessToken, error: null };
    } catch (error) {
      const networkError =
        error instanceof ApiError
          ? error
          : new ApiError(
              'Sunucuya ulaşılamadı. İnternet bağlantınızı ve API adresini kontrol edin.',
              { kind: 'network' },
            );
      return { accessToken: null, error: networkError };
    }
  })().finally(() => {
    refreshPromise = null;
  });

  return refreshPromise;
}

export async function apiRequest(path, options = {}) {
  if (!apiBaseUrl) {
    throw new ApiError(apiConfigError, { kind: 'configuration' });
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const isRefreshPath = normalizedPath === '/auth/refresh';
  const requiresAuth = options.auth !== false && !isRefreshPath;
  const requestEpoch = authEpoch;
  let accessToken = null;

  try {
    if (requiresAuth) {
      accessToken = await getAccessToken();
      if (!accessToken) {
        const refreshOutcome = await refreshAccessToken(null);
        accessToken = refreshOutcome.accessToken;
        if (!accessToken) {
          throw (
            refreshOutcome.error ??
            new ApiError(
              'Oturumunuz bulunamadı veya süresi doldu. Lütfen yeniden giriş yapın.',
              { kind: 'authentication', status: 401, code: 'UNAUTHORIZED' },
            )
          );
        }
      }
    }

    let result = await performFetch(normalizedPath, options, accessToken);

    if (
      !result.ok &&
      result.status === 401 &&
      requiresAuth &&
      result.payload?.code !== 'INVALID_CREDENTIALS'
    ) {
      if (authEpoch !== requestEpoch) {
        throw buildApiError(401, result.payload, { isAuthFailure: true });
      }
      const refreshOutcome = await refreshAccessToken(accessToken);
      if (!refreshOutcome.accessToken) {
        throw refreshOutcome.error ?? buildApiError(401, result.payload, { isAuthFailure: true });
      }

      result = await performFetch(normalizedPath, options, refreshOutcome.accessToken);
      if (!result.ok && result.status === 401) {
        if (authEpoch === requestEpoch) {
          await clearTokens();
          emitAuthInvalidated();
        }
        throw buildApiError(401, result.payload, { isAuthFailure: true });
      }
    }

    if (!result.ok) {
      throw buildApiError(result.status, result.payload);
    }

    return result.payload;
  } catch (error) {
    if (__DEV__) {
      console.info(`[API ${error.kind ?? 'unknown'}] ${options.method ?? 'GET'} ${path}`, {
        status: error.status ?? null,
        code: error.code ?? null,
        message: error.message,
      });
    }
    throw error;
  }
}
