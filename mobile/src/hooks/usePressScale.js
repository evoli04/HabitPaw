import { useCallback, useEffect } from 'react';
import { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useMotionReduced } from './useMotionReduced';

const PRESS_SPRING = { damping: 16, stiffness: 380, mass: 0.6 };

/**
 * Provides a snappy UI-thread press-in / press-out scale spring for button components.
 */
export function usePressScale(disabled = false, targetScale = 0.97) {
  const { reduced, reduceMotionConfig } = useMotionReduced();
  const scale = useSharedValue(1);

  useEffect(() => {
    if (disabled || reduced) {
      scale.value = 1;
    }
  }, [disabled, reduced, scale]);

  const onPressIn = useCallback(() => {
    if (disabled || reduced) return;
    scale.value = withSpring(targetScale, {
      ...PRESS_SPRING,
      reduceMotion: reduceMotionConfig,
    });
  }, [disabled, reduced, reduceMotionConfig, scale, targetScale]);

  const onPressOut = useCallback(() => {
    if (reduced) {
      scale.value = 1;
      return;
    }
    scale.value = withSpring(1, {
      ...PRESS_SPRING,
      reduceMotion: reduceMotionConfig,
    });
  }, [reduced, reduceMotionConfig, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return { onPressIn, onPressOut, animatedStyle };
}
