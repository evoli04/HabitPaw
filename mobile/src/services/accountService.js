import { apiRequest, bumpAuthEpoch } from './apiClient';
import { emitSessionChange, emitTokensUpdated } from './authEvents';
import { cancelAllHabitReminders } from './notificationService';
import { clearPersistedQueryCache } from '../components/system/queryPersistence';
import { clearLlmConfig, clearTokens, setCachedUser, setTokens } from './secureStorage';

export async function updateProfile({ displayName }) {
  const updated = await apiRequest('/auth/me', {
    method: 'PATCH',
    body: { displayName: displayName.trim() },
  });
  if (updated?.id) {
    await setCachedUser(updated);
  }
  return updated;
}

export async function changePassword({ currentPassword, newPassword }) {
  const data = await apiRequest('/auth/change-password', {
    method: 'POST',
    body: { currentPassword, newPassword },
  });
  if (data?.accessToken && data?.refreshToken) {
    bumpAuthEpoch();
    const tokens = {
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
    };
    await setTokens(tokens);
    emitTokensUpdated(tokens);
    if (data.user) {
      await setCachedUser(data.user);
    }
  }
  return data;
}

export async function deleteAccount(password) {
  await apiRequest('/auth/me', {
    method: 'DELETE',
    body: { password },
  });
  bumpAuthEpoch();
  await cancelAllHabitReminders().catch(() => undefined);
  await clearPersistedQueryCache().catch(() => undefined);
  await clearTokens();
  await clearLlmConfig();
  emitSessionChange(null);
}

export function exportData() {
  return apiRequest('/auth/me/export');
}

export function requestPasswordReset(email) {
  return apiRequest('/auth/forgot-password', {
    method: 'POST',
    auth: false,
    body: { email: email.trim().toLowerCase() },
  });
}

export function resetPassword({ email, code, newPassword }) {
  return apiRequest('/auth/reset-password', {
    method: 'POST',
    auth: false,
    body: {
      email: email.trim().toLowerCase(),
      code: code.trim(),
      newPassword,
    },
  });
}
