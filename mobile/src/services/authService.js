import NetInfo from '@react-native-community/netinfo';
import { apiConfigError, apiRequest, bumpAuthEpoch } from './apiClient';
import { emitSessionChange } from './authEvents';
import { cancelAllHabitReminders } from './notificationService';
import { clearPersistedQueryCache } from '../components/system/queryPersistence';
import {
  clearTokens,
  getCachedUser,
  getRefreshToken,
  getTokens,
  setCachedUser,
  setTokens,
} from './secureStorage';

function requireConfig() {
  if (apiConfigError) {
    throw new Error(apiConfigError);
  }
}

function decodeJwtPayload(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    if (typeof globalThis.atob !== 'function') return null;
    const binary = globalThis.atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const json =
      typeof TextDecoder === 'function'
        ? new TextDecoder().decode(bytes)
        : decodeURIComponent(escape(binary));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function buildSession(data) {
  return {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    expiresIn: data.expiresIn,
    user: data.user,
  };
}

export async function signUp({ name, email, password }) {
  requireConfig();
  const data = await apiRequest('/auth/register', {
    method: 'POST',
    auth: false,
    body: {
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password,
    },
  });
  bumpAuthEpoch();
  await setTokens({ accessToken: data.accessToken, refreshToken: data.refreshToken });
  await setCachedUser(data.user);
  const session = buildSession(data);
  emitSessionChange(session);
  return { session, user: data.user };
}

export async function signIn({ email, password }) {
  requireConfig();
  const data = await apiRequest('/auth/login', {
    method: 'POST',
    auth: false,
    body: {
      email: email.trim().toLowerCase(),
      password,
    },
  });
  bumpAuthEpoch();
  await setTokens({ accessToken: data.accessToken, refreshToken: data.refreshToken });
  await setCachedUser(data.user);
  const session = buildSession(data);
  emitSessionChange(session);
  return { session, user: data.user };
}

export async function signOut() {
  bumpAuthEpoch();
  const refreshToken = await getRefreshToken();
  if (refreshToken && !apiConfigError) {
    await apiRequest('/auth/logout', {
      method: 'POST',
      auth: false,
      body: { refreshToken },
    }).catch(() => undefined);
  }
  await cancelAllHabitReminders().catch(() => undefined);
  await clearPersistedQueryCache().catch(() => undefined);
  await clearTokens();
  emitSessionChange(null);
}

export async function getCurrentUser() {
  requireConfig();
  return apiRequest('/auth/me');
}

function isAuthRejectionError(error) {
  if (!error) return false;
  if (error.kind === 'configuration' || error.kind === 'authentication') {
    return true;
  }
  return error.status === 400 || error.status === 401 || error.status === 403;
}

async function resolveFallbackSession({ accessToken, refreshToken }) {
  const latest = await getTokens();
  const effectiveAccess = latest.accessToken ?? accessToken;
  const effectiveRefresh = latest.refreshToken ?? refreshToken;
  if (!effectiveAccess && !effectiveRefresh) {
    return null;
  }

  const cachedUser = await getCachedUser();
  const payload = decodeJwtPayload(effectiveAccess);
  const fallbackUser = cachedUser?.id
    ? cachedUser
    : payload?.sub
      ? { id: payload.sub, email: payload.email ?? null }
      : null;

  if (!fallbackUser) {
    return null;
  }

  return {
    accessToken: effectiveAccess,
    refreshToken: effectiveRefresh,
    user: fallbackUser,
  };
}

export async function getSession() {
  requireConfig();
  const { accessToken, refreshToken } = await getTokens();
  if (!accessToken && !refreshToken) {
    return null;
  }

  try {
    const netState = await NetInfo.fetch();
    if (netState?.isConnected === false) {
      return await resolveFallbackSession({ accessToken, refreshToken });
    }
  } catch {
    // Proceed to network verification if NetInfo lookup fails.
  }

  try {
    const user = await getCurrentUser();
    const latest = await getTokens();
    if (!latest.accessToken || !user?.id) {
      return null;
    }
    await setCachedUser(user);
    return {
      accessToken: latest.accessToken,
      refreshToken: latest.refreshToken,
      user,
    };
  } catch (error) {
    if (isAuthRejectionError(error)) {
      return null;
    }

    return resolveFallbackSession({ accessToken, refreshToken });
  }
}
