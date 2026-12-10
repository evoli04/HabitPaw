import { useEffect, useMemo, useRef, useState } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useMotionReduced } from '../../hooks/useMotionReduced';
import { createStyles } from './DailyProgressCard.styles';

export default function DailyProgressCard({ completed, total }) {
  const percent = total ? Math.round((completed / total) * 100) : 0;
  const targetRatio = Math.max(0, Math.min(1, percent / 100));
  const { colors } = useAppTheme();
  const { reduced, reduceMotionConfig } = useMotionReduced();
  const { width } = useWindowDimensions();
  const styles = useMemo(() => createStyles(colors, width < 360), [colors, width]);

  const [displayPercent, setDisplayPercent] = useState(percent);
  const prevPercentRef = useRef(percent);
  const trackWidth = useSharedValue(0);
  const progressRatio = useSharedValue(targetRatio);
  const animPercent = useSharedValue(percent);

  useEffect(() => {
    const prev = prevPercentRef.current;
    prevPercentRef.current = percent;

    if (reduced) {
      progressRatio.value = targetRatio;
      animPercent.value = percent;
      setDisplayPercent(percent);
      return;
    }

    if (prev === percent) return;

    progressRatio.value = withTiming(targetRatio, {
      duration: 450,
      easing: Easing.out(Easing.cubic),
      reduceMotion: reduceMotionConfig,
    });
    animPercent.value = withTiming(percent, {
      duration: 450,
      easing: Easing.out(Easing.cubic),
      reduceMotion: reduceMotionConfig,
    });
  }, [animPercent, percent, progressRatio, reduceMotionConfig, reduced, targetRatio]);

  useAnimatedReaction(
    () => Math.round(animPercent.value),
    (current, previous) => {
      if (previous !== null && current !== previous) {
        scheduleOnRN(setDisplayPercent, current);
      }
    },
  );

  const fillAnimatedStyle = useAnimatedStyle(() => {
    const scale = progressRatio.value;
    const widthPx = trackWidth.value;
    if (widthPx <= 0) {
      return {
        opacity: scale > 0 ? 1 : 0,
        transform: [{ scaleX: scale }],
      };
    }
    return {
      opacity: scale > 0 ? 1 : 0,
      transform: [
        { translateX: (-widthPx * (1 - scale)) / 2 },
        { scaleX: scale },
      ],
    };
  });

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <View style={styles.copy}>
          <Text style={styles.label}>Günlük ilerleme</Text>
          <Text style={styles.count}>{completed} / {total} tamamlandı</Text>
        </View>
        <Text style={styles.percent}>%{displayPercent}</Text>
      </View>
      <View
        onLayout={(event) => {
          trackWidth.value = event.nativeEvent.layout.width;
        }}
        style={styles.track}
      >
        <Animated.View style={[styles.fill, { width: '100%' }, fillAnimatedStyle]} />
      </View>
    </View>
  );
}
