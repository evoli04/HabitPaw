import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { openExternalUrl } from '../../constants/legal';
import { useAppDialog } from '../../contexts/DialogContext';
import { useAppTheme } from '../../hooks/useAppTheme';
import { radii, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import CatCharacter from '../cat/CatCharacter';
import AppBackground from '../common/AppBackground';
import AppButton from '../common/AppButton';

export default function AppGateScreen({
  mode,
  maintenanceMessage,
  minSupportedVersion,
  currentVersion,
  updateUrl,
  onRetry,
  retrying = false,
}) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showDialog } = useAppDialog();
  const isMaintenance = mode === 'maintenance';

  const handleUpdate = () => {
    openExternalUrl(updateUrl, (message) =>
      showDialog({ title: 'Bağlantı açılamadı', message, tone: 'danger' }),
    );
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.safeArea}>
        <View accessibilityRole="alert" style={styles.container}>
          <CatCharacter mood={isMaintenance ? 'sleepy' : 'neutral'} />
          <View style={styles.card}>
            <Text style={styles.title}>
              {isMaintenance ? 'Bakımdayız' : 'Güncelleme gerekli'}
            </Text>
            <Text style={styles.message}>
              {isMaintenance
                ? maintenanceMessage
                : `HabitPaw'ı kullanmaya devam etmek için uygulamanı en az ${minSupportedVersion} sürümüne güncellemelisin. (Mevcut sürüm: ${currentVersion})`}
            </Text>
            <View style={styles.actions}>
              {!isMaintenance ? (
                <AppButton
                  title="Güncelle"
                  icon="download-outline"
                  onPress={handleUpdate}
                />
              ) : null}
              <AppButton
                title="Tekrar kontrol et"
                variant={isMaintenance ? 'primary' : 'outline'}
                icon="refresh-outline"
                loading={retrying}
                disabled={retrying}
                onPress={onRetry}
              />
            </View>
          </View>
        </View>
      </SafeAreaView>
    </AppBackground>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: 'transparent' },
    container: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.lg,
      gap: spacing.lg,
    },
    card: {
      width: '100%',
      maxWidth: 420,
      gap: spacing.md,
      padding: spacing.lg,
      borderRadius: radii.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    title: {
      ...typography.title,
      color: colors.textPrimary,
      textAlign: 'center',
    },
    message: {
      ...typography.body,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    actions: {
      gap: spacing.sm,
      marginTop: spacing.xs,
    },
  });
