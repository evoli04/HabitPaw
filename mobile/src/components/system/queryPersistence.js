import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { QueryClient, onlineManager } from '@tanstack/react-query';
import Constants from 'expo-constants';

export const QUERY_CACHE_KEY = 'habitpaw_query_cache_v1';
export const QUERY_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const ALLOWED_PERSIST_ROOT_KEYS = new Set(['habits', 'progress', 'coins', 'shop']);

let onlineListenerRegistered = false;

export function setupOnlineManager() {
  if (onlineListenerRegistered) return;
  onlineListenerRegistered = true;
  onlineManager.setEventListener((setOnline) =>
    NetInfo.addEventListener((state) => {
      const isOnline = Boolean(state.isConnected) && state.isInternetReachable !== false;
      setOnline(isOnline);
    }),
  );
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      gcTime: QUERY_CACHE_MAX_AGE_MS,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});

export const queryPersister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: QUERY_CACHE_KEY,
  throttleTime: 1000,
});

export const queryPersistOptions = {
  persister: queryPersister,
  maxAge: QUERY_CACHE_MAX_AGE_MS,
  buster: Constants.expoConfig?.version ?? '1.0.0',
  dehydrateOptions: {
    shouldDehydrateQuery: (query) => {
      if (query.state.status !== 'success') return false;
      const rootKey = Array.isArray(query.queryKey) ? query.queryKey[0] : null;
      return typeof rootKey === 'string' && ALLOWED_PERSIST_ROOT_KEYS.has(rootKey);
    },
  },
};

export async function clearPersistedQueryCache() {
  queryClient.clear();
  try {
    await queryPersister.removeClient();
  } catch {
    await AsyncStorage.removeItem(QUERY_CACHE_KEY).catch(() => undefined);
  }
}
