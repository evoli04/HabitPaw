import { StyleSheet } from 'react-native';
import { layout, radii, spacing } from '../../theme/spacing';
import { createShadows } from '../../theme/shadows';
import { typography } from '../../theme/typography';

export const createStyles = (colors) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: 'transparent' },
    content: {
      flexGrow: 1,
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      gap: spacing.md,
    },
    hero: { alignItems: 'center', gap: spacing.xs },
    title: { ...typography.title, color: colors.textPrimary, textAlign: 'center' },
    subtitle: { ...typography.body, color: colors.textSecondary, textAlign: 'center' },
    noticeBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radii.md,
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    noticeText: { ...typography.caption, color: colors.textPrimary, flex: 1, lineHeight: 20 },
    glassCard: {
      ...createShadows(colors).card,
      gap: spacing.sm,
      padding: spacing.lg,
      borderRadius: radii.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    errorCard: {
      gap: spacing.xs,
      padding: spacing.md,
      borderRadius: radii.md,
      backgroundColor: colors.inputBackground,
      borderWidth: 1,
      borderColor: colors.danger,
    },
    error: { ...typography.caption, color: colors.danger },
    supportLink: {
      alignSelf: 'flex-start',
      minHeight: layout.minTouchTarget,
      justifyContent: 'center',
      paddingVertical: 2,
    },
    supportLinkText: {
      ...typography.label,
      color: colors.primary,
      textDecorationLine: 'underline',
    },
  });
