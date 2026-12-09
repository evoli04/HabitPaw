import { StyleSheet } from 'react-native';
import { radii, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { createShadows } from '../../theme/shadows';

export const createStyles = (colors) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: 'transparent' },
    content: {
      flexGrow: 1,
      justifyContent: 'flex-start',
      paddingHorizontal: spacing.md,
      paddingTop: spacing.sm,
      gap: spacing.md,
    },
    hero: { alignItems: 'center', gap: 2 },
    title: { ...typography.title, color: colors.textPrimary, textAlign: 'center' },
    subtitle: { ...typography.body, color: colors.textSecondary, textAlign: 'center' },
    glassCard: {
      ...createShadows(colors).card,
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radii.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    consentGroup: { gap: 4 },
    consentRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
      paddingVertical: 2,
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
      borderColor: colors.primaryButton,
      backgroundColor: colors.primaryButton,
    },
    checkboxError: {
      borderColor: colors.danger,
    },
    consentText: {
      ...typography.caption,
      color: colors.textSecondary,
      flex: 1,
      lineHeight: 19,
    },
    consentLink: {
      color: colors.primary,
      fontWeight: '600',
      textDecorationLine: 'underline',
    },
    error: { fontSize: 12, lineHeight: 16, color: colors.danger },
  });
