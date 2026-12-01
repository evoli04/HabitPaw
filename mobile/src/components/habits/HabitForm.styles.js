import { StyleSheet } from 'react-native';
import { radii, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

export const createStyles = (colors) => StyleSheet.create({
  form: {
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  group: { gap: spacing.sm },
  label: { ...typography.label, color: colors.textPrimary },
  frequencyRow: { flexDirection: 'row', gap: spacing.sm },
  frequency: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.inputBackground,
  },
  frequencySelected: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  frequencyText: { ...typography.caption, color: colors.textSecondary, textAlign: 'center' },
  frequencyTextSelected: { color: colors.primary, fontWeight: '700' },
  reminderGroup: { gap: spacing.sm },
  timeField: {
    minHeight: 54,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.inputBackground,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  timeFieldPressed: { opacity: 0.8 },
  timeFieldInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  timeValue: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
  },
  timePlaceholder: {
    color: colors.placeholder,
  },
  iosPickerCard: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceElevated,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  iosDoneButton: {
    alignSelf: 'flex-end',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.sm,
    backgroundColor: colors.primaryLight,
  },
  iosDoneText: {
    ...typography.label,
    color: colors.primary,
  },
  clearReminder: {
    alignSelf: 'flex-end',
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  clearReminderPressed: { opacity: 0.7 },
  clearReminderText: { ...typography.caption, color: colors.danger, fontWeight: '700' },
  error: { ...typography.caption, color: colors.danger },
});
