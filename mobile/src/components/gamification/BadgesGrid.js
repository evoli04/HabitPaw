import { Ionicons } from '@expo/vector-icons';
import { memo, useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppDialog } from '../../contexts/DialogContext';
import { useBadges, useGamification } from '../../contexts/GamificationContext';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useSafeIsFocused } from '../../hooks/useSafeIsFocused';
import { radii, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

function formatEarnedDate(iso) {
  if (!iso) return null;
  try {
    return new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }).format(
      new Date(iso),
    );
  } catch {
    return null;
  }
}

function BadgesGrid() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { badges, isLoading, isError, refetch } = useBadges();
  const { markBadgesHandled } = useGamification();
  const { showDialog } = useAppDialog();
  const isFocused = useSafeIsFocused();

  const list = useMemo(() => (Array.isArray(badges?.badges) ? badges.badges : []), [badges]);

  // Badges visible on this screen count as seen.
  useEffect(() => {
    if (!isFocused) return;
    const unseen = list.filter((badge) => badge.earned && badge.seen === false).map((badge) => badge.id);
    if (unseen.length > 0) markBadgesHandled(unseen);
  }, [isFocused, list, markBadgesHandled]);

  if (isLoading) return null;

  if (isError || !badges) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>Rozetler</Text>
        <Pressable accessibilityRole="button" onPress={() => refetch()} style={styles.retry}>
          <Text style={styles.retryText}>Rozetler yüklenemedi. Tekrar dene</Text>
        </Pressable>
      </View>
    );
  }

  const openDetail = (badge) => {
    const earnedDate = formatEarnedDate(badge.earnedAt);
    showDialog({
      title: badge.name,
      message: badge.earned
        ? `${badge.description}${earnedDate ? `\nKazanıldı: ${earnedDate}` : ''}`
        : `${badge.description}\nNasıl kazanılır: ${badge.hint ?? badge.description}`,
    });
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{`Rozetler (${badges.earnedCount}/${badges.total})`}</Text>
      <View style={styles.grid}>
        {list.map((badge) => (
          <Pressable
            key={badge.id}
            accessibilityRole="button"
            accessibilityLabel={
              badge.earned
                ? `${badge.name} rozeti kazanıldı`
                : `${badge.name} rozeti kilitli. ${badge.hint ?? ''}`
            }
            onPress={() => openDetail(badge)}
            style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
          >
            <View style={[styles.iconWrap, badge.earned ? styles.iconEarned : styles.iconLocked]}>
              <Ionicons
                name={badge.earned ? badge.icon : 'lock-closed'}
                size={28}
                color={badge.earned ? colors.flame : colors.textSecondary}
              />
              {badge.earned && badge.seen === false ? <View style={styles.dot} /> : null}
            </View>
            <Text
              maxFontSizeMultiplier={1.3}
              numberOfLines={2}
              style={[styles.name, !badge.earned && styles.nameLocked]}
            >
              {badge.name}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    card: {
      gap: spacing.md,
      padding: spacing.lg,
      borderRadius: radii.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    title: { ...typography.heading, color: colors.textPrimary },
    grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md },
    cell: { width: '33.333%', alignItems: 'center', gap: spacing.xs, paddingHorizontal: 2 },
    pressed: { opacity: 0.7 },
    iconWrap: {
      width: 60,
      height: 60,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconEarned: { backgroundColor: colors.flameSurface, borderWidth: 1, borderColor: colors.flame },
    iconLocked: { backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.border },
    dot: {
      position: 'absolute',
      top: 4,
      right: 4,
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.danger,
    },
    name: { ...typography.caption, color: colors.textPrimary, textAlign: 'center' },
    nameLocked: { color: colors.textSecondary },
    retry: { minHeight: 44, justifyContent: 'center' },
    retryText: { ...typography.label, color: colors.primary },
  });

export default memo(BadgesGrid);
