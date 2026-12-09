import { Ionicons } from '@expo/vector-icons';
import NetInfo from '@react-native-community/netinfo';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../hooks/useAppTheme';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

export function useOfflineStatus() {
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    const updateState = (state) => {
      if (state?.isConnected === null && state?.isInternetReachable === null) return;
      const offline = state?.isConnected === false || state?.isInternetReachable === false;
      setIsOffline(offline);
    };

    NetInfo.fetch().then(updateState).catch(() => undefined);
    const unsubscribe = NetInfo.addEventListener(updateState);
    return () => unsubscribe();
  }, []);

  return isOffline;
}

export default function OfflineBanner({ isOffline: externalOffline }) {
  const detectedOffline = useOfflineStatus();
  const isOffline = externalOffline !== undefined ? externalOffline : detectedOffline;
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);

  if (!isOffline) return null;

  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.banner, { paddingTop: Math.max(insets.top, 6) }]}
    >
      <Ionicons name="cloud-offline-outline" size={16} color={colors.onWarning} />
      <Text style={styles.text}>Çevrimdışısın — son kaydedilen veriler gösteriliyor</Text>
    </View>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.md,
      paddingBottom: 6,
      backgroundColor: colors.warning,
    },
    text: {
      ...typography.caption,
      color: colors.onWarning,
      fontWeight: '700',
    },
  });
