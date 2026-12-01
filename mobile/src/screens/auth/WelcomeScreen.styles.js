import { StyleSheet } from 'react-native';
import { radii, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

export const createStyles = (colors) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: 'transparent' },
    content: {
      flexGrow: 1,
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.lg,
      gap: spacing.xl,
    },
    configBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radii.lg,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.danger,
    },
    configBannerCopy: { flex: 1, gap: 2 },
    configBannerTitle: { ...typography.label, color: colors.danger },
    configBannerText: { ...typography.caption, color: colors.textPrimary },
    hero: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
    title: { ...typography.hero, color: colors.primary },
    slogan: { ...typography.heading, color: colors.textPrimary, textAlign: 'center' },
    description: { ...typography.body, color: colors.textSecondary, textAlign: 'center' },
    actions: { gap: spacing.sm },
  });
