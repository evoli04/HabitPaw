import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { ROUTES } from '../../constants/routes';
import { useGamification } from '../../contexts/GamificationContext';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useMotionReduced } from '../../hooks/useMotionReduced';
import { spacing } from '../../theme/spacing';
import {
  getStreakAccessibilityLabel,
  getStreakVisualState,
  hasRecentFreeze,
} from '../../utils/streakState';
import StreakDetailsSheet from './StreakDetailsSheet';

/**
 * Flame + number shown in the ScreenTopBar left slot. Hidden while loading or on error
 * so a failed request never breaks the top bar.
 */
function StreakCounter() {
  const { streak } = useGamification();
  const navigation = useNavigation();
  const { colors } = useAppTheme();
  const { reduced, reduceMotionConfig } = useMotionReduced();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const scale = useSharedValue(1);
  const prevCurrentRef = useRef(null);

  const current = streak?.current ?? null;

  useEffect(() => {
    if (current === null) return;
    const prev = prevCurrentRef.current;
    prevCurrentRef.current = current;
    if (prev === null || current <= prev || reduced) return;
    scale.value = withSequence(
      withTiming(1.25, { duration: 130, easing: Easing.out(Easing.cubic), reduceMotion: reduceMotionConfig }),
      withSpring(1, { damping: 10, stiffness: 320, mass: 0.7, reduceMotion: reduceMotionConfig }),
    );
  }, [current, reduceMotionConfig, reduced, scale]);

  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const openShop = useCallback(() => {
    setSheetOpen(false);
    navigation.navigate(ROUTES.SHOP);
  }, [navigation]);

  if (!streak || typeof streak.current !== 'number') return null;

  const state = getStreakVisualState(streak);
  const frozenMarker = hasRecentFreeze(streak);
  const filled = state === 'completed';
  const faded = state === 'atRisk' || state === 'frozen' || state === 'idle';
  const iconColor = state === 'empty' ? colors.textSecondary : colors.flame;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={getStreakAccessibilityLabel(streak)}
        onPress={() => setSheetOpen(true)}
        style={({ pressed }) => [styles.touch, pressed && styles.pressed]}
      >
        <Animated.View style={[styles.pill, filled && styles.pillFilled, animatedStyle]}>
          <Ionicons
            name={filled ? 'flame' : 'flame-outline'}
            size={22}
            color={iconColor}
            style={faded ? styles.fadedIcon : null}
          />
          <Text maxFontSizeMultiplier={1.35} style={[styles.value, state === 'empty' && styles.valueEmpty]}>
            {streak.current}
          </Text>
          {state === 'atRisk' || state === 'frozen' ? <View style={styles.riskDot} /> : null}
          {frozenMarker ? <Ionicons name="snow" size={13} color={colors.primary} /> : null}
        </Animated.View>
      </Pressable>
      <StreakDetailsSheet
        visible={sheetOpen}
        streak={streak}
        onClose={() => setSheetOpen(false)}
        onBuyFreeze={openShop}
      />
    </>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    touch: { minHeight: 44, justifyContent: 'center' },
    pressed: { opacity: 0.75 },
    pill: {
      minHeight: 40,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      borderRadius: 20,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
    },
    pillFilled: { backgroundColor: colors.flameSurface, borderColor: colors.flame },
    fadedIcon: { opacity: 0.75 },
    value: { color: colors.textPrimary, fontSize: 16, fontWeight: '900' },
    valueEmpty: { color: colors.textSecondary },
    riskDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.flame, marginLeft: spacing.xs / 2 },
  });

export default memo(StreakCounter);
