import { Ionicons } from '@expo/vector-icons';
import { memo, useMemo } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '../../hooks/useAppTheme';
import { layout, radii, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { getStreakVisualState } from '../../utils/streakState';

function StatTile({ icon, label, value, styles, colors, accessibilityLabel }) {
  return (
    <View accessible accessibilityLabel={accessibilityLabel ?? `${label}: ${value}`} style={styles.tile}>
      <Ionicons name={icon} size={22} color={colors.flame} />
      <Text maxFontSizeMultiplier={1.35} style={styles.tileValue}>
        {value}
      </Text>
      <Text maxFontSizeMultiplier={1.35} style={styles.tileLabel}>
        {label}
      </Text>
    </View>
  );
}

function StreakDetailsSheet({ visible, streak, onClose, onBuyFreeze }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const state = getStreakVisualState(streak);
  const held = streak?.freezes?.held ?? 0;
  const max = streak?.freezes?.max ?? 2;
  const next = streak?.nextMilestone ?? null;
  const remaining = next && streak ? Math.max(0, next - streak.current) : null;

  let warning = null;
  if (state === 'frozen') {
    warning = `Bugün tamamlamazsan ${streak.willConsumeFreezes} dondurma harcanacak ve serin korunacak.`;
  } else if (state === 'atRisk') {
    warning = 'Serin risk altında. Bugün bir alışkanlık tamamlayarak koru.';
  } else if (streak?.broken) {
    warning = 'Serin bozuldu. Bugün yeniden başlayabilirsin.';
  }

  return (
    <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Seri detaylarını kapat"
          style={styles.backdrop}
          onPress={onClose}
        />
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.headerIcon}>
              <Ionicons name="flame" size={28} color={colors.flame} />
            </View>
            <View style={styles.headerCopy}>
              <Text maxFontSizeMultiplier={1.35} style={styles.title}>
                {streak?.current ?? 0} günlük seri
              </Text>
              <Text maxFontSizeMultiplier={1.35} style={styles.subtitle}>
                {streak?.completedToday ? 'Bugün tamamlandı' : 'Bugün henüz tamamlanmadı'}
              </Text>
            </View>
          </View>
          <View style={styles.tiles}>
            <StatTile
              icon="flame-outline"
              label="Mevcut seri"
              value={`${streak?.current ?? 0} gün`}
              styles={styles}
              colors={colors}
            />
            <StatTile
              icon="trophy-outline"
              label="En uzun seri"
              value={`${streak?.longest ?? 0} gün`}
              styles={styles}
              colors={colors}
            />
            <StatTile
              icon="snow-outline"
              label="Dondurma"
              value={`${held}/${max}`}
              accessibilityLabel={`Dondurma: ${max} hakkın ${held} tanesi elinde`}
              styles={styles}
              colors={colors}
            />
          </View>
          {warning ? (
            <View accessibilityRole="alert" style={styles.warning}>
              <Ionicons name="alert-circle-outline" size={20} color={colors.warningText} />
              <Text maxFontSizeMultiplier={1.35} style={styles.warningText}>
                {warning}
              </Text>
            </View>
          ) : null}
          <Text maxFontSizeMultiplier={1.35} style={styles.milestone}>
            {next
              ? `Sonraki hedef: ${next} gün (${remaining === 0 ? 'bugün tamamla' : `${remaining} gün kaldı`})`
              : 'Tüm seri hedeflerine ulaştın!'}
          </Text>
          <Text maxFontSizeMultiplier={1.35} style={styles.help}>
            Dondurma, bir günü kaçırırsan serini otomatik korur. Her gün en az bir alışkanlık tamamla; planlı
            alışkanlığın olmayan günler seriyi bozmaz.
          </Text>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dondurma al, mağazayı aç"
              onPress={onBuyFreeze}
              style={({ pressed }) => [styles.button, styles.buttonPrimary, pressed && styles.pressed]}
            >
              <Ionicons name="snow" size={18} color={colors.onPrimary} />
              <Text maxFontSizeMultiplier={1.35} style={styles.buttonTextPrimary}>
                Dondurma al
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Kapat"
              onPress={onClose}
              style={({ pressed }) => [styles.button, pressed && styles.pressed]}
            >
              <Text maxFontSizeMultiplier={1.35} style={styles.buttonText}>
                Kapat
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, backgroundColor: colors.backdrop },
    backdrop: { ...StyleSheet.absoluteFill },
    card: {
      width: '100%',
      maxWidth: 430,
      padding: spacing.lg,
      gap: spacing.md,
      borderRadius: 26,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      shadowColor: colors.shadow,
      shadowOpacity: 0.2,
      shadowRadius: 24,
      elevation: 18,
    },
    header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    headerIcon: {
      width: 52,
      height: 52,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.flameSurface,
    },
    headerCopy: { flex: 1, minWidth: 0 },
    title: { ...typography.heading, color: colors.textPrimary },
    subtitle: { ...typography.caption, color: colors.textSecondary },
    tiles: { flexDirection: 'row', gap: spacing.sm },
    tile: {
      flex: 1,
      alignItems: 'center',
      gap: 2,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.xs,
      borderRadius: radii.md,
      backgroundColor: colors.flameSurface,
    },
    tileValue: { ...typography.subtitle, color: colors.textPrimary },
    tileLabel: { ...typography.caption, color: colors.textSecondary, textAlign: 'center' },
    warning: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.sm,
      borderRadius: radii.sm,
      backgroundColor: colors.primaryLight,
    },
    warningText: { ...typography.label, flex: 1, color: colors.warningText },
    milestone: { ...typography.label, color: colors.textPrimary },
    help: { ...typography.caption, color: colors.textSecondary },
    actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm },
    button: {
      minHeight: layout.minTouchTarget,
      minWidth: 92,
      flexDirection: 'row',
      gap: spacing.xs,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
      borderRadius: 15,
      borderWidth: 1,
      borderColor: colors.border,
    },
    buttonPrimary: { backgroundColor: colors.primaryButton, borderColor: colors.primaryButton },
    pressed: { opacity: 0.8 },
    buttonText: { ...typography.label, color: colors.textPrimary },
    buttonTextPrimary: { ...typography.label, color: colors.onPrimary },
  });

export default memo(StreakDetailsSheet);
