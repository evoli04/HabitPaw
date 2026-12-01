import { StyleSheet } from 'react-native';
import { shadows } from '../../theme/shadows';
import { radii, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

export const createStyles = (colors) => StyleSheet.create({
  card: {
    ...shadows.card,
    shadowColor: colors.shadow,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  title: { ...typography.subtitle, color: colors.textPrimary },
  subtitle: { ...typography.caption, color: colors.textSecondary },
  selectedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.primaryLight,
  },
  selectedDate: { ...typography.label, color: colors.primary },
  selectedValue: { ...typography.caption, color: colors.textPrimary, fontWeight: '600' },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  chartRowMonth: {
    gap: 2,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  barColumnMonth: {
    gap: 4,
  },
  topValue: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  topValueSelected: {
    color: colors.primary,
    fontWeight: '800',
  },
  track: {
    width: '100%',
    maxWidth: 26,
    height: 116,
    borderRadius: 10,
    backgroundColor: colors.progressTrack,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  trackMonth: {
    maxWidth: 12,
    height: 104,
    borderRadius: 6,
  },
  trackEmpty: {
    opacity: 0.45,
  },
  trackSelected: {
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  fill: {
    width: '100%',
    borderRadius: 6,
  },
  xLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  xLabelMonth: {
    fontSize: 10,
    lineHeight: 14,
  },
  xLabelSelected: {
    color: colors.primary,
    fontWeight: '800',
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
});
