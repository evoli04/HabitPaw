import { StyleSheet } from 'react-native';
import { layout, radii, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

export const createStyles = (colors) => StyleSheet.create({
  safeArea: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.lg },
  balanceCard: { alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radii.round, backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.border },
  balanceLabel: { ...typography.caption, color: colors.textSecondary },
  balance: { ...typography.heading, color: colors.textPrimary, lineHeight: 24 },
  hero: { alignItems: 'center', padding: spacing.lg, borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  heroTitle: { ...typography.title, fontSize: 27, color: colors.textPrimary, textAlign: 'center' },
  heroText: { ...typography.body, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xs },
  catStage: { marginTop: spacing.sm, position: 'relative' },
  equippedLabel: { ...typography.label, color: colors.primary, marginTop: spacing.xs },
  sectionTitle: { ...typography.heading, color: colors.textPrimary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  itemCard: { width: '47.5%', minHeight: 300, padding: spacing.md, borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  premiumCard: { borderColor: colors.accentBorder, borderWidth: 2 },
  premiumLabel: { ...typography.caption, color: colors.warningText, fontWeight: '800', textAlign: 'center', marginBottom: spacing.xs },
  itemVisual: { height: 92, alignItems: 'center', justifyContent: 'center', borderRadius: radii.md, backgroundColor: colors.primaryLight },
  itemImage: { width: '94%', height: '94%' },
  itemName: { ...typography.subtitle, color: colors.textPrimary, marginTop: spacing.md },
  itemDescription: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.xs, flexGrow: 1 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.md },
  price: { ...typography.subtitle, color: colors.textPrimary },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    marginTop: spacing.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radii.round,
    borderWidth: 1,
  },
  statusBadgeOwned: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  statusBadgeEquipped: {
    backgroundColor: colors.successSurface,
    borderColor: colors.success,
  },
  statusBadgeText: {
    ...typography.caption,
    fontWeight: '700',
  },
  statusBadgeTextOwned: {
    color: colors.primary,
  },
  statusBadgeTextEquipped: {
    color: colors.successText,
  },
  action: { minHeight: layout.minTouchTarget, alignItems: 'center', justifyContent: 'center', marginTop: spacing.md, borderRadius: radii.md, backgroundColor: colors.primaryButton },
  actionOwned: { backgroundColor: colors.primaryLight, borderWidth: 1, borderColor: colors.primary },
  actionEquipped: { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
  actionPressed: { opacity: 0.75 },
  actionText: { ...typography.label, color: colors.onPrimary },
  actionOwnedText: { color: colors.primary },
  actionEquippedText: { color: colors.textPrimary },
  footnote: { ...typography.caption, color: colors.textSecondary, textAlign: 'center' },
});
