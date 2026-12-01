import { StyleSheet } from 'react-native';
import { radii, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { shadows } from '../../theme/shadows';

export const createStyles = (colors) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: 'transparent' },
    flex: { flex: 1 },
    content: { flexGrow: 1, justifyContent: 'center', padding: spacing.lg, gap: spacing.lg },
    hero: { alignItems: 'center', gap: spacing.xs },
    title: { ...typography.title, color: colors.textPrimary, textAlign: 'center' },
    subtitle: { ...typography.body, color: colors.textSecondary, textAlign: 'center' },
    glassCard: {
      ...shadows.card,
      gap: spacing.md,
      padding: spacing.lg,
      borderRadius: radii.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    consentGroup: { gap: spacing.xs },
    consentRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
      paddingVertical: spacing.xs,
    },
    checkboxTouch: { paddingTop: 2 },
    checkbox: {
      width: 22,
      height: 22,
      borderRadius: 6,
      borderWidth: 1.5,
      borderColor: colors.border,
      backgroundColor: colors.inputBackground,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkboxChecked: {
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
    checkboxError: {
      borderColor: colors.danger,
    },
    consentText: {
      ...typography.caption,
      color: colors.textSecondary,
      flex: 1,
      lineHeight: 20,
    },
    consentLink: {
      color: colors.primary,
      fontWeight: '600',
      textDecorationLine: 'underline',
    },
    error: { ...typography.caption, color: colors.danger },
  });
