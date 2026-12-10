import { useCallback, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useMotionReduced } from '../../hooks/useMotionReduced';
import { createShadows } from '../../theme/shadows';
import CoinIcon from './CoinIcon';

export const COIN_FLIGHT_DURATION_MS = 440;

function CoinFlightToken({ flight, overlayOrigin, onComplete }) {
  const { colors } = useAppTheme();
  const { width, height } = useWindowDimensions();
  const { reduced, reduceMotionConfig } = useMotionReduced();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const completedRef = useRef(false);
  const progress = useSharedValue(0);

  const hasSource = Boolean(flight.sourceOrigin && (flight.sourceOrigin.x > 0 || flight.sourceOrigin.y > 0));
  const hasTarget = Boolean(flight.targetOrigin && (flight.targetOrigin.x > 0 || flight.targetOrigin.y > 0));

  const startX = hasSource ? flight.sourceOrigin.x - overlayOrigin.x : width - 104;
  const startY = hasSource ? flight.sourceOrigin.y - overlayOrigin.y : height * 0.52;
  const endX = hasSource && hasTarget ? flight.targetOrigin.x - overlayOrigin.x : startX;
  const endY = hasSource && hasTarget ? flight.targetOrigin.y - overlayOrigin.y : startY - 100;
  const isArc = hasSource && hasTarget;
  const midY = (startY + endY) / 2 - 28;

  const finishOnce = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete(flight.id);
  }, [flight.id, onComplete]);

  useEffect(() => {
    if (reduced) {
      finishOnce();
      return undefined;
    }

    progress.value = 0;
    progress.value = withTiming(
      1,
      {
        duration: COIN_FLIGHT_DURATION_MS,
        easing: Easing.out(Easing.cubic),
        reduceMotion: reduceMotionConfig,
      },
      () => {
        'worklet';
        scheduleOnRN(finishOnce);
      },
    );

    const safetyTimer = setTimeout(finishOnce, COIN_FLIGHT_DURATION_MS + 180);
    return () => clearTimeout(safetyTimer);
  }, [finishOnce, progress, reduceMotionConfig, reduced]);

  const animatedStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const translateX = interpolate(t, [0, 1], [startX, endX], Extrapolation.CLAMP);
    const translateY = isArc
      ? interpolate(t, [0, 0.45, 1], [startY, midY, endY], Extrapolation.CLAMP)
      : interpolate(t, [0, 1], [startY, endY], Extrapolation.CLAMP);
    const scale = interpolate(t, [0, 0.2, 0.8, 1], [0.75, 1.12, 1, 0.8], Extrapolation.CLAMP);
    const opacity = interpolate(t, [0, 0.14, 0.78, 1], [0, 1, 1, 0], Extrapolation.CLAMP);

    return {
      opacity,
      transform: [{ translateX }, { translateY }, { scale }],
    };
  });

  return (
    <Animated.View style={[styles.token, animatedStyle]}>
      <CoinIcon size={20} />
      <Text maxFontSizeMultiplier={1.25} style={styles.tokenText}>
        +{flight.amount}
      </Text>
    </Animated.View>
  );
}

/**
 * Top-level non-interactive overlay rendering "+N" coin tokens flying toward CoinBadge.
 */
export default function CoinFlightOverlay({ flights, overlayRef, overlayOrigin, onMeasureOverlay, onComplete }) {
  return (
    <View
      ref={overlayRef}
      collapsable={false}
      onLayout={onMeasureOverlay}
      pointerEvents="none"
      style={styles.overlay}
    >
      {flights.map((flight) => (
        <CoinFlightToken
          key={flight.id}
          flight={flight}
          overlayOrigin={overlayOrigin}
          onComplete={onComplete}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 999,
    elevation: 999,
  },
});

const createStyles = (colors) =>
  StyleSheet.create({
    token: {
      position: 'absolute',
      left: 0,
      top: 0,
      marginLeft: -36,
      marginTop: -17,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingVertical: 5,
      paddingHorizontal: 10,
      borderRadius: 999,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1.5,
      borderColor: colors.coinGoldBorder,
      ...createShadows(colors).card,
    },
    tokenText: {
      fontSize: 14,
      fontWeight: '900',
      color: colors.coinGoldText,
    },
  });
