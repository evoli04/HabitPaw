import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Updates from 'expo-updates';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useAppDialog } from '../contexts/DialogContext';

const OTA_CHECK_INTERVAL_MS = 15 * 60 * 1000;
const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

/**
 * Checks for EAS OTA updates on launch and foreground transitions (throttled to 15 min)
 * in standalone release builds and prompts the user to reload when an update is downloaded.
 */
export function useOtaUpdates() {
  const { showDialog } = useAppDialog();
  const appStateRef = useRef(AppState.currentState);
  const lastCheckedAtRef = useRef(0);
  const inFlightRef = useRef(false);
  const promptedUpdateIdRef = useRef(null);

  const checkForOtaUpdate = useCallback(async () => {
    if (__DEV__ || isExpoGo || !Updates.isEnabled) {
      return;
    }

    const now = Date.now();
    if (inFlightRef.current || now - lastCheckedAtRef.current < OTA_CHECK_INTERVAL_MS) {
      return;
    }

    inFlightRef.current = true;
    lastCheckedAtRef.current = now;

    try {
      const checkResult = await Updates.checkForUpdateAsync();
      if (!checkResult.isAvailable) {
        return;
      }

      const fetchResult = await Updates.fetchUpdateAsync();
      if (!fetchResult.isNew) {
        return;
      }

      const fetchedId = fetchResult.manifest?.id ?? 'pending';
      if (promptedUpdateIdRef.current === fetchedId) {
        return;
      }
      promptedUpdateIdRef.current = fetchedId;

      showDialog({
        title: 'Yeni sürüm hazır',
        message: 'Yeni bir güncelleme indirildi. Uygulamak için uygulamayı yeniden başlatabilirsin.',
        actions: [
          { text: 'Sonra', style: 'cancel' },
          {
            text: 'Şimdi yeniden başlat',
            onPress: () => {
              Updates.reloadAsync().catch((error) => {
                if (__DEV__) {
                  console.info('[OTA] Uygulama yeniden başlatılamadı:', error);
                }
              });
            },
          },
        ],
      });
    } catch (error) {
      if (__DEV__) {
        console.info('[OTA] Güncelleme kontrolü başarısız:', error);
      }
    } finally {
      inFlightRef.current = false;
    }
  }, [showDialog]);

  useEffect(() => {
    if (__DEV__ || isExpoGo || !Updates.isEnabled) {
      return undefined;
    }

    checkForOtaUpdate();
    const subscription = AppState.addEventListener('change', (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;
      if (prevState !== 'active' && nextState === 'active') {
        checkForOtaUpdate();
      }
    });

    return () => subscription.remove();
  }, [checkForOtaUpdate]);
}
