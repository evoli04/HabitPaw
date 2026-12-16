import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AppGateScreen from './src/components/system/AppGateScreen';
import ErrorBoundary from './src/components/system/ErrorBoundary';
import OfflineBanner, { useOfflineStatus } from './src/components/system/OfflineBanner';
import UpdateBanner from './src/components/system/UpdateBanner';
import {
  queryClient,
  queryPersistOptions,
  setupOnlineManager,
} from './src/components/system/queryPersistence';
import LoadingScreen from './src/components/common/LoadingScreen';
import { AuthProvider } from './src/contexts/AuthContext';
import { CoinProvider } from './src/contexts/CoinContext';
import { DialogProvider } from './src/contexts/DialogContext';
import { ShopProvider } from './src/contexts/ShopContext';
import { ThemeProvider } from './src/contexts/ThemeContext';
import { useAppTheme } from './src/hooks/useAppTheme';
import { useAuth } from './src/hooks/useAuth';
import { useDayRollover } from './src/hooks/useDayRollover';
import { useOtaUpdates } from './src/hooks/useOtaUpdates';
import RootNavigator from './src/navigation/RootNavigator';
import {
  dismissUpdateVersion,
  evaluateAppConfig,
  fetchAppConfig,
  getCurrentAppVersion,
  isUpdateVersionDismissed,
} from './src/services/appConfigService';

setupOnlineManager();

export default function App() {
  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <ThemeProvider>
          <DialogProvider>
            <AppContent />
          </DialogProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}

function AppContent() {
  const { isDark, themeInitializing } = useAppTheme();
  if (themeInitializing) {
    return <LoadingScreen message="Tema hazırlanıyor…" />;
  }
  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={queryPersistOptions}
      // The restored cache may be from another day: show it, then refetch.
      onSuccess={() => queryClient.invalidateQueries()}
    >
      <AuthProvider>
        <AppStatusWrapper isDark={isDark} />
      </AuthProvider>
    </PersistQueryClientProvider>
  );
}

function AppStatusWrapper({ isDark }) {
  useOtaUpdates();
  useDayRollover();
  const isOffline = useOfflineStatus();
  const appStateRef = useRef(AppState.currentState);
  const [appConfig, setAppConfig] = useState(null);
  const [retryingConfig, setRetryingConfig] = useState(false);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const currentVersion = getCurrentAppVersion();

  const checkConfig = useCallback(async ({ force = false } = {}) => {
    const config = await fetchAppConfig({ force });
    if (config) {
      setAppConfig(config);
    }
  }, []);

  useEffect(() => {
    checkConfig({ force: true });
    const subscription = AppState.addEventListener('change', (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;
      if (prevState !== 'active' && nextState === 'active') {
        checkConfig({ force: false });
      }
    });
    return () => subscription.remove();
  }, [checkConfig]);

  const status = evaluateAppConfig(appConfig, currentVersion);

  useEffect(() => {
    let mounted = true;
    if (!status.updateAvailable || !status.latestVersion) {
      setUpdateDismissed(false);
      return undefined;
    }
    isUpdateVersionDismissed(status.latestVersion).then((dismissed) => {
      if (mounted) setUpdateDismissed(dismissed);
    });
    return () => {
      mounted = false;
    };
  }, [status.latestVersion, status.updateAvailable]);

  const handleRetryConfig = useCallback(async () => {
    setRetryingConfig(true);
    try {
      await checkConfig({ force: true });
    } finally {
      setRetryingConfig(false);
    }
  }, [checkConfig]);

  const handleDismissUpdate = useCallback(async () => {
    setUpdateDismissed(true);
    await dismissUpdateVersion(status.latestVersion);
  }, [status.latestVersion]);

  if (status.gate === 'maintenance' || status.gate === 'force_update') {
    return (
      <>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <AppGateScreen
          mode={status.gate === 'maintenance' ? 'maintenance' : 'update'}
          maintenanceMessage={status.maintenanceMessage}
          minSupportedVersion={status.minSupportedVersion}
          currentVersion={currentVersion}
          updateUrl={status.updateUrl}
          onRetry={handleRetryConfig}
          retrying={retryingConfig}
        />
      </>
    );
  }

  const showUpdateBanner = Boolean(
    status.updateAvailable && status.latestVersion && !updateDismissed,
  );

  return (
    <View style={{ flex: 1 }}>
      <OfflineBanner isOffline={isOffline} />
      {showUpdateBanner ? (
        <UpdateBanner
          latestVersion={status.latestVersion}
          updateUrl={status.updateUrl}
          includeTopInset={!isOffline}
          onDismiss={handleDismissUpdate}
        />
      ) : null}
      <SessionContent isDark={isDark} />
    </View>
  );
}

function SessionContent({ isDark }) {
  const { user } = useAuth();
  const content = (
    <View style={{ flex: 1 }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <RootNavigator />
    </View>
  );

  if (!user) return content;

  return (
    <CoinProvider key={user.id} userId={user.id}>
      <ShopProvider userId={user.id}>{content}</ShopProvider>
    </CoinProvider>
  );
}
