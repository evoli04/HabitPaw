import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { openExternalUrl } from '../../constants/legal';
import { useAppDialog } from '../../contexts/DialogContext';
import { useAppTheme } from '../../hooks/useAppTheme';
import { radii, spacing } from '../../theme/spacing';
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
      accessibilityRole="banner"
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
        style={({ pressed }) => [styles.actionButton, pressed && { opacity: 0.75 }]}
      >
        <Text style={styles.actionText}>Güncelle</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Güncelleme bildirimini kapat"
        hitSlop={10}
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
      paddingHorizontal: spacing.md,
      paddingBottom: 8,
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
    actionButton: {
      paddingHorizontal: spacing.sm,
      paddingVertical: 4,
      borderRadius: radii.sm,
      backgroundColor: colors.primary,
    },
    actionText: {
      ...typography.caption,
      color: colors.white,
      fontWeight: '700',
    },
    closeButton: {
      padding: 2,
    },
  });
