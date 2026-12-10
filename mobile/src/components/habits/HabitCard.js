import { memo, useEffect, useMemo, useRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  FadeInDown,
  FadeOut,
  interpolate,
  interpolateColor,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { getFrequencyLabel } from '../../constants/habits';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useMotionReduced } from '../../hooks/useMotionReduced';
import { formatReminderTime } from '../../utils/timeUtils';
import { createStyles } from './HabitCard.styles';

function HabitCard({
  habit,
  index = 0,
  initialStagger = false,
  onPress,
  onToggle,
  onCheckOrigin,
  toggling = false,
}) {
  const time = formatReminderTime(habit.reminderTime);
  const { colors } = useAppTheme();
  const { reduced, reduceMotionConfig } = useMotionReduced();
  const { width } = useWindowDimensions();
  const styles = useMemo(() => createStyles(colors, width < 360), [colors, width]);

  const checkBoxRef = useRef(null);
  const completed = Boolean(habit.completedToday);
  const prevCompletedRef = useRef(completed);
  const progress = useSharedValue(completed ? 1 : 0);
  const boxScale = useSharedValue(1);

  const isInactive = habit.isActive === false;
  const streakCount =
    typeof habit.currentStreak === 'number'
      ? habit.currentStreak
      : typeof habit.streak === 'number'
        ? habit.streak
        : null;

  useEffect(() => {
    const wasCompleted = prevCompletedRef.current;
    prevCompletedRef.current = completed;

    if (reduced) {
      progress.value = completed ? 1 : 0;
      boxScale.value = 1;
      return;
    }

    if (wasCompleted === completed) return;

    if (completed) {
      progress.value = withTiming(1, {
        duration: 240,
        easing: Easing.out(Easing.cubic),
        reduceMotion: reduceMotionConfig,
      });
      boxScale.value = withSequence(
        withTiming(1.2, {
          duration: 110,
          easing: Easing.out(Easing.cubic),
          reduceMotion: reduceMotionConfig,
        }),
        withSpring(1, {
          damping: 11,
          stiffness: 360,
          mass: 0.7,
          reduceMotion: reduceMotionConfig,
        }),
      );
      return;
    }

    progress.value = withTiming(0, {
      duration: 150,
      easing: Easing.inOut(Easing.quad),
      reduceMotion: reduceMotionConfig,
    });
    boxScale.value = withTiming(1, {
      duration: 150,
      easing: Easing.out(Easing.quad),
      reduceMotion: reduceMotionConfig,
    });
  }, [boxScale, completed, progress, reduceMotionConfig, reduced]);

  const checkBoxAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: boxScale.value }],
    backgroundColor: interpolateColor(progress.value, [0, 1], [colors.surface, colors.success]),
    borderColor: interpolateColor(progress.value, [0, 1], [colors.primary, colors.success]),
  }));

  const checkIconAnimatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      {
        scale: interpolate(progress.value, [0, 0.55, 1], [0.35, 0.85, 1], Extrapolation.CLAMP),
      },
    ],
  }));

  const titleAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [1, 0.78], Extrapolation.CLAMP),
  }));

  const handleTogglePress = () => {
    if (!onToggle) return;
    if (onCheckOrigin && checkBoxRef.current?.measureInWindow) {
      checkBoxRef.current.measureInWindow((x, y, w, h) => {
        if (w > 0 && h > 0) {
          onCheckOrigin(habit.id, { x: x + w / 2, y: y + h / 2 });
        }
      });
    }
    onToggle();
  };

  const enteringAnim = reduced
    ? undefined
    : initialStagger
      ? FadeInDown.duration(240).delay(Math.min(index, 6) * 45).reduceMotion(reduceMotionConfig)
      : FadeInDown.duration(200).reduceMotion(reduceMotionConfig);
  const exitingAnim = reduced
    ? undefined
    : FadeOut.duration(180).reduceMotion(reduceMotionConfig);
  const layoutAnim = reduced
    ? undefined
    : LinearTransition.duration(220).reduceMotion(reduceMotionConfig);

  return (
    <Animated.View
      entering={enteringAnim}
      exiting={exitingAnim}
      layout={layoutAnim}
      style={[styles.animatedCard, isInactive && styles.inactiveCard]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${habit.title} alışkanlığı`}
        disabled={!onPress}
        onPress={onPress}
        style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      >
        {onToggle ? (
          <View ref={checkBoxRef} collapsable={false} style={styles.checkTouch}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: completed }}
              accessibilityLabel={
                completed
                  ? `${habit.title} tamamlandı, geri almak için dokun`
                  : `${habit.title} tamamlandı olarak işaretle`
              }
              disabled={toggling}
              hitSlop={8}
              onPress={handleTogglePress}
              style={styles.checkTouch}
            >
              <Animated.View style={[styles.check, checkBoxAnimatedStyle]}>
                {toggling ? (
                  <ActivityIndicator size="small" color={completed ? colors.onSuccess : colors.primary} />
                ) : (
                  <Animated.View pointerEvents="none" style={checkIconAnimatedStyle}>
                    <Ionicons name="checkmark" size={20} color={colors.onSuccess} />
                  </Animated.View>
                )}
              </Animated.View>
            </Pressable>
          </View>
        ) : (
          <View style={[styles.icon, isInactive && styles.iconInactive]}>
            <Ionicons
              name={isInactive ? 'pause-circle-outline' : 'paw-outline'}
              size={24}
              color={isInactive ? colors.textSecondary : colors.primary}
            />
          </View>
        )}
        <View style={styles.content}>
          <Animated.View style={titleAnimatedStyle}>
            {/* key remounts the Text on toggle: Android does not repaint a changed textDecorationLine on a mounted Text. */}
            <Text
              key={completed ? 'title-done' : 'title-open'}
              style={[styles.title, completed && styles.completed]}
              numberOfLines={2}
            >
              {habit.title}
            </Text>
          </Animated.View>
          {habit.description ? (
            <Text style={styles.description} numberOfLines={2}>
              {habit.description}
            </Text>
          ) : null}
          <Text style={[styles.meta, isInactive && styles.metaInactive]}>
            {getFrequencyLabel(habit.frequency)}
            {time ? ` • ${time}` : ''}
            {streakCount !== null && streakCount > 0 ? ` • 🔥 ${streakCount} gün` : ''}
            {isInactive ? ' • Pasif' : ''}
          </Text>
        </View>
        {onPress ? <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} /> : null}
      </Pressable>
    </Animated.View>
  );
}

export default memo(HabitCard);
