import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { SITE_URL } from '../constants/legal';
import { apiConfigError, apiRequest } from './apiClient';

export const APP_CONFIG_CHECK_INTERVAL_MS = 5 * 60 * 1000;
const DISMISSED_UPDATE_PREFIX = 'habitpaw_dismissed_update_';
const DEFAULT_UPDATE_URL = `${SITE_URL}/#indir`;

let lastCheckedAt = 0;
let cachedConfig = null;

export function getCurrentAppVersion() {
  return Constants.expoConfig?.version ?? '1.0.0';
}

export function parseSemver(version) {
  if (typeof version !== 'string') return null;
  const cleaned = version.trim().replace(/^v/i, '').split('-')[0].split('+')[0];
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(cleaned);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function compareSemver(a, b) {
  const parsedA = parseSemver(a);
  const parsedB = parseSemver(b);
  if (!parsedA || !parsedB) return 0;
  for (let i = 0; i < 3; i += 1) {
    if (parsedA[i] > parsedB[i]) return 1;
    if (parsedA[i] < parsedB[i]) return -1;
  }
  return 0;
}

export async function fetchAppConfig({ force = false } = {}) {
  if (apiConfigError) return null;

  const now = Date.now();
  if (!force && lastCheckedAt > 0 && now - lastCheckedAt < APP_CONFIG_CHECK_INTERVAL_MS) {
    return cachedConfig;
  }

  lastCheckedAt = now;
  try {
    // A forced check ("Tekrar dene") must skip the HTTP cache (Cache-Control max-age).
    const path = force ? `/app-config?_=${now}` : '/app-config';
    const config = await apiRequest(path, {
      method: 'GET',
      auth: false,
      timeout: 6000,
    });
    if (config && typeof config === 'object') {
      cachedConfig = config;
    }
    return cachedConfig;
  } catch {
    return cachedConfig;
  }
}

export function evaluateAppConfig(config, currentVersion = getCurrentAppVersion()) {
  if (!config || typeof config !== 'object') {
    return {
      gate: null,
      updateAvailable: false,
      latestVersion: null,
      minSupportedVersion: null,
      updateUrl: DEFAULT_UPDATE_URL,
      maintenanceMessage: null,
    };
  }

  const updateUrl =
    typeof config.updateUrl === 'string' && config.updateUrl.trim()
      ? config.updateUrl.trim()
      : DEFAULT_UPDATE_URL;

  if (config.maintenance === true) {
    return {
      gate: 'maintenance',
      updateAvailable: false,
      latestVersion: config.latestVersion ?? null,
      minSupportedVersion: config.minSupportedVersion ?? null,
      updateUrl,
      maintenanceMessage:
        typeof config.maintenanceMessage === 'string' && config.maintenanceMessage.trim()
          ? config.maintenanceMessage.trim()
          : 'Uygulamamız şu anda planlı bakımda. Kısa süre içinde tekrar hizmetinizde olacağız.',
    };
  }

  if (
    typeof config.minSupportedVersion === 'string' &&
    compareSemver(currentVersion, config.minSupportedVersion) < 0
  ) {
    return {
      gate: 'force_update',
      updateAvailable: true,
      latestVersion: config.latestVersion ?? config.minSupportedVersion,
      minSupportedVersion: config.minSupportedVersion,
      updateUrl,
      maintenanceMessage: null,
    };
  }

  if (
    typeof config.latestVersion === 'string' &&
    compareSemver(currentVersion, config.latestVersion) < 0
  ) {
    return {
      gate: null,
      updateAvailable: true,
      latestVersion: config.latestVersion,
      minSupportedVersion: config.minSupportedVersion ?? null,
      updateUrl,
      maintenanceMessage: null,
    };
  }

  return {
    gate: null,
    updateAvailable: false,
    latestVersion: config.latestVersion ?? null,
    minSupportedVersion: config.minSupportedVersion ?? null,
    updateUrl,
    maintenanceMessage: null,
  };
}

export async function isUpdateVersionDismissed(version) {
  if (!version) return false;
  try {
    const value = await AsyncStorage.getItem(`${DISMISSED_UPDATE_PREFIX}${version}`);
    return value === 'true';
  } catch {
    return false;
  }
}

export async function dismissUpdateVersion(version) {
  if (!version) return;
  try {
    await AsyncStorage.setItem(`${DISMISSED_UPDATE_PREFIX}${version}`, 'true');
  } catch {
    // Ignore storage write failures for dismissible banner.
  }
}
