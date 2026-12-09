import { StyleSheet } from 'react-native';
import { layout, radii, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

export const createStyles = (colors, compact) => StyleSheet.create({
  scroll: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    paddingHorizontal: compact ? spacing.md : spacing.lg,
    paddingTop: compact ? spacing.xs : spacing.sm,
    gap: compact ? spacing.md : spacing.lg,
  },
  header: {},
  greeting: {
    ...typography.title,
    fontSize: compact ? 27 : typography.title.fontSize,
    lineHeight: compact ? 34 : typography.title.lineHeight,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  date: { ...typography.body, color: colors.textSecondary, textTransform: 'capitalize' },
  catArea: { alignItems: 'center', gap: compact ? spacing.sm : spacing.md, marginVertical: -spacing.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: {
    ...typography.heading,
    fontSize: compact ? 20 : typography.heading.fontSize,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  list: { gap: spacing.sm },
  error: { ...typography.caption, color: colors.danger, textAlign: 'center' },
  claimErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.danger,
    backgroundColor: colors.surface,
  },
  claimErrorText: {
    ...typography.caption,
    color: colors.danger,
    flex: 1,
    fontWeight: '600',
  },
  retryButton: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radii.sm,
    backgroundColor: colors.primaryButton,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryButtonPressed: { opacity: 0.78 },
  retryButtonText: {
    ...typography.caption,
    color: colors.onPrimary,
    fontWeight: '700',
  },
});
