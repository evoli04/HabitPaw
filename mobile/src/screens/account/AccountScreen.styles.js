import { StyleSheet } from 'react-native';
import { radii, spacing } from '../../theme/spacing';
import { createShadows } from '../../theme/shadows';
import { typography } from '../../theme/typography';

export const createStyles = (colors) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: 'transparent' },
    flex: { flex: 1 },
    content: { flexGrow: 1, padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.lg },
    card: {
      ...createShadows(colors).card,
      gap: spacing.md,
      padding: spacing.lg,
      borderRadius: radii.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    infoCard: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radii.lg,
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.border,
    },
    dangerCard: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radii.lg,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.danger,
    },
    infoCopy: { flex: 1, gap: 4 },
    infoTitle: { ...typography.label, color: colors.textPrimary },
    dangerTitle: { ...typography.label, color: colors.danger },
    infoText: { ...typography.caption, color: colors.textSecondary, lineHeight: 20 },
    sectionTitle: { ...typography.heading, color: colors.textPrimary },
    list: { gap: spacing.xs },
    listItem: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
    },
    bullet: { ...typography.body, color: colors.danger, lineHeight: 20 },
    listText: { ...typography.caption, color: colors.textSecondary, flex: 1, lineHeight: 20 },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 4,
    },
    summaryLabel: { ...typography.caption, color: colors.textSecondary },
    summaryValue: { ...typography.label, color: colors.textPrimary },
    error: { ...typography.caption, color: colors.danger },
  });
