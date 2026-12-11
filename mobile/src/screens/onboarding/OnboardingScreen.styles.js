import { StyleSheet } from 'react-native';
import { createShadows } from '../../theme/shadows';
import { layout, radii, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

export const createStyles = (colors) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: 'transparent' },
    topBar: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      alignItems: 'center',
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.xs,
    },
    skipButton: {
      minHeight: layout.minTouchTarget,
      minWidth: 64,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
      borderRadius: radii.round,
    },
    skipText: {
      ...typography.label,
      color: colors.textSecondary,
    },
    pager: {
      flex: 1,
    },
    page: {
      flex: 1,
    },
    pageContent: {
      flexGrow: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      gap: spacing.lg,
    },
    visualWrap: {
      alignItems: 'center',
      justifyContent: 'center',
      width: '100%',
    },
    moodStrip: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: spacing.xs,
      width: '100%',
    },
    moodPill: {
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: radii.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    moodLabel: {
      ...typography.caption,
      fontSize: 11,
      color: colors.textSecondary,
      fontWeight: '600',
    },
    flowCard: {
      ...createShadows(colors).card,
      width: '100%',
      padding: spacing.lg,
      borderRadius: radii.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: spacing.md,
    },
    flowRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-around',
      gap: spacing.xs,
    },
    flowStep: {
      alignItems: 'center',
      gap: 6,
      flex: 1,
    },
    flowIconWrap: {
      width: 48,
      height: 48,
      borderRadius: radii.md,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    flowStepLabel: {
      ...typography.caption,
      color: colors.textPrimary,
      fontWeight: '600',
      textAlign: 'center',
    },
    shopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    shopThumb: {
      flex: 1,
      alignItems: 'center',
      gap: 4,
      paddingVertical: spacing.sm,
      paddingHorizontal: 4,
      borderRadius: radii.md,
      backgroundColor: colors.inputBackground,
      borderWidth: 1,
      borderColor: colors.border,
    },
    shopImg: {
      width: 46,
      height: 46,
    },
    shopLabel: {
      ...typography.caption,
      fontSize: 11,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    peekGroup: {
      width: '100%',
    },
    peekCat: {
      alignSelf: 'flex-end',
      marginBottom: -6,
      zIndex: 1,
    },
    privacyCard: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radii.lg,
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.border,
    },
    privacyText: {
      ...typography.caption,
      color: colors.textPrimary,
      flex: 1,
      lineHeight: 20,
    },
    copy: {
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.sm,
    },
    title: {
      ...typography.title,
      color: colors.textPrimary,
      textAlign: 'center',
    },
    description: {
      ...typography.body,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    permissionArea: {
      width: '100%',
      gap: spacing.xs,
    },
    permissionNote: {
      ...typography.caption,
      color: colors.primary,
      textAlign: 'center',
      fontWeight: '600',
    },
    footer: {
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.lg,
      paddingTop: spacing.sm,
      gap: spacing.md,
    },
    dots: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
    },
    dotTouch: {
      minWidth: layout.minTouchTarget,
      minHeight: layout.minTouchTarget,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.border,
    },
    dotActive: {
      width: 24,
      backgroundColor: colors.primary,
    },
  });
