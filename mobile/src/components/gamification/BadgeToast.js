import { Ionicons } from '@expo/vector-icons';
import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useMotionReduced } from '../../hooks/useMotionReduced';
import { radii, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

const VISIBLE_MS = 3000;
const OFFSCREEN = -140;

/**
 * Short banner that slides in from the top for a newly earned badge.
 * Under reduced motion it only fades (no translation).
 */
function BadgeToast({ badge, onDone }) {
  const { colors } = useAppTheme();
  const { reduced, reduceMotionConfig } = useMotionReduced();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const translateY = useSharedValue(reduced ? 0 : OFFSCREEN);
  const opacity = useSharedValue(0);
  const finishedRef = useRef(false);
  const hideTimerRef = useRef(null);
  const safetyTimerRef = useRef(null);

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);
    onDone?.();
  }, [onDone]);

  const hide = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    safetyTimerRef.current = setTimeout(finish, 500);
    const config = { duration: 220, easing: Easing.in(Easing.cubic), reduceMotion: reduceMotionConfig };
    if (!reduced) translateY.value = withTiming(OFFSCREEN, config);
    opacity.value = withTiming(0, config, () => {
      'worklet';
      scheduleOnRN(finish);
    });
  }, [finish, opacity, reduceMotionConfig, reduced, translateY]);

  useEffect(() => {
    const config = { duration: 260, easing: Easing.out(Easing.cubic), reduceMotion: reduceMotionConfig };
    opacity.value = withTiming(1, config);
    if (!reduced) translateY.value = withTiming(0, config);
    hideTimerRef.current = setTimeout(hide, VISIBLE_MS);
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <View pointerEvents="box-none" style={[styles.host, { paddingTop: insets.top + spacing.sm }]}>
      <Animated.View style={[styles.animated, animatedStyle]}>
        <Pressable
          accessibilityRole="alert"
          accessibilityLabel={`Yeni rozet: ${badge.name}. ${badge.description}`}
          accessibilityLiveRegion="polite"
          onPress={hide}
          style={styles.toast}
        >
          <View style={styles.iconWrap}>
            <Ionicons name={badge.icon || 'ribbon'} size={26} color={colors.flame} />
          </View>
          <View style={styles.copy}>
            <Text maxFontSizeMultiplier={1.35} style={styles.kicker}>
              Yeni rozet!
            </Text>
            <Text maxFontSizeMultiplier={1.35} numberOfLines={1} style={styles.name}>
              {badge.name}
            </Text>
            <Text maxFontSizeMultiplier={1.35} numberOfLines={1} style={styles.description}>
              {badge.description}
            </Text>
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    host: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      paddingHorizontal: spacing.md,
      alignItems: 'center',
      zIndex: 100,
      elevation: 100,
    },
    animated: { width: '100%', maxWidth: 430 },
    toast: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      padding: spacing.md,
      borderRadius: radii.md,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      shadowColor: colors.shadow,
      shadowOpacity: 0.22,
      shadowRadius: 16,
      elevation: 12,
    },
    iconWrap: {
      width: 48,
      height: 48,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.flameSurface,
    },
    copy: { flex: 1, minWidth: 0 },
    kicker: { ...typography.caption, color: colors.textSecondary },
    name: { ...typography.subtitle, color: colors.textPrimary },
    description: { ...typography.caption, color: colors.textSecondary },
  });

export default memo(BadgeToast);
