import { StyleSheet } from 'react-native';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

export const createStyles = (colors) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: 'transparent' },
  content: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    padding: spacing.lg,
    gap: spacing.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 96,
  },
  headerCopy: { flex: 1 },
  title: { ...typography.title, color: colors.textPrimary, flexShrink: 1 },
  subtitle: { ...typography.body, color: colors.textSecondary },
  sections: { gap: spacing.lg },
  section: { gap: spacing.sm },
  sectionTitle: { ...typography.label, color: colors.textPrimary },
  sectionTitleMuted: { ...typography.label, color: colors.textSecondary },
  list: { gap: spacing.sm },
});
