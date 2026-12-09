import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { openExternalUrl } from '../../constants/legal';
import { useAppDialog } from '../../contexts/DialogContext';
import { useAppTheme } from '../../hooks/useAppTheme';
import { layout, radii, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

export default function UpdateBanner({ latestVersion, updateUrl, onDismiss, includeTopInset = true }) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { showDialog } = useAppDialog();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const handleOpenUpdate = () => {
    openExternalUrl(updateUrl, (message) =>
      showDialog({ title: 'Bağlantı açılamadı', message, tone: 'danger' }),
    );
  };

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.banner,
        { paddingTop: includeTopInset ? Math.max(insets.top, 6) : 8 },
      ]}
    >
      <Ionicons name="sparkles-outline" size={16} color={colors.primary} />
      <Text numberOfLines={1} style={styles.text}>
        Yeni sürüm hazır (v{latestVersion})
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Uygulamayı güncelle"
        onPress={handleOpenUpdate}
        style={({ pressed }) => [styles.actionTouch, pressed && { opacity: 0.75 }]}
      >
        <View style={styles.actionButton}>
          <Text maxFontSizeMultiplier={1.35} style={styles.actionText}>
            Güncelle
          </Text>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Güncelleme bildirimini kapat"
        onPress={onDismiss}
        style={({ pressed }) => [styles.closeButton, pressed && { opacity: 0.7 }]}
      >
        <Ionicons name="close" size={18} color={colors.textSecondary} />
      </Pressable>
    </View>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingLeft: spacing.md,
      paddingRight: spacing.xs,
      paddingBottom: 4,
      backgroundColor: colors.primaryLight,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    text: {
      ...typography.caption,
      color: colors.textPrimary,
      fontWeight: '600',
      flex: 1,
    },
    actionTouch: {
      minHeight: layout.minTouchTarget,
      minWidth: layout.minTouchTarget,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionButton: {
      paddingHorizontal: spacing.sm,
      paddingVertical: 6,
      borderRadius: radii.sm,
      backgroundColor: colors.primaryButton,
    },
    actionText: {
      ...typography.caption,
      color: colors.onPrimary,
      fontWeight: '700',
    },
    closeButton: {
      minWidth: layout.minTouchTarget,
      minHeight: layout.minTouchTarget,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
