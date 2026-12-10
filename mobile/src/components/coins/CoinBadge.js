import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useCoins } from '../../contexts/CoinContext';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useMotionReduced } from '../../hooks/useMotionReduced';
import { useSafeIsFocused } from '../../hooks/useSafeIsFocused';
import CoinIcon from './CoinIcon';

export default function CoinBadge() {
  const { balance, displayedTargetBalance, isLoading, registerBadgeTarget } = useCoins();
  const { colors } = useAppTheme();
  const { reduced, reduceMotionConfig } = useMotionReduced();
  const isFocused = useSafeIsFocused();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const badgeRef = useRef(null);
  const initializedRef = useRef(false);
  const prevTargetRef = useRef(displayedTargetBalance);
  const [displayBalance, setDisplayBalance] = useState(displayedTargetBalance);

  const badgeScale = useSharedValue(1);
  const animBalance = useSharedValue(displayedTargetBalance);

  useEffect(() => {
    if (!isFocused) return undefined;
    const unregister = registerBadgeTarget((done) => {
      if (!badgeRef.current?.measureInWindow) {
        done(null);
        return;
      }
      badgeRef.current.measureInWindow((x, y, width, height) => {
        if (width > 0 && height > 0) {
          done({ x: x + width / 2, y: y + height / 2 });
        } else {
          done(null);
        }
      });
    });
    return unregister;
  }, [isFocused, registerBadgeTarget]);

  useEffect(() => {
    if (isLoading) return;

    if (!initializedRef.current) {
      initializedRef.current = true;
      prevTargetRef.current = displayedTargetBalance;
      animBalance.value = displayedTargetBalance;
      setDisplayBalance(displayedTargetBalance);
      return;
    }

    const prev = prevTargetRef.current;
    prevTargetRef.current = displayedTargetBalance;

    if (displayedTargetBalance === prev) return;

    if (reduced || displayedTargetBalance < prev) {
      badgeScale.value = 1;
      animBalance.value = displayedTargetBalance;
      setDisplayBalance(displayedTargetBalance);
      return;
    }

    badgeScale.value = withSequence(
      withTiming(1.15, {
        duration: 120,
        easing: Easing.out(Easing.cubic),
        reduceMotion: reduceMotionConfig,
      }),
      withSpring(1, {
        damping: 11,
        stiffness: 320,
        mass: 0.7,
        reduceMotion: reduceMotionConfig,
      }),
    );

    animBalance.value = withTiming(displayedTargetBalance, {
      duration: 500,
      easing: Easing.out(Easing.cubic),
      reduceMotion: reduceMotionConfig,
    });
  }, [animBalance, badgeScale, displayedTargetBalance, isLoading, reduceMotionConfig, reduced]);

  useAnimatedReaction(
    () => Math.round(animBalance.value),
    (current, previous) => {
      if (previous !== null && current !== previous) {
        scheduleOnRN(setDisplayBalance, current);
      }
    },
  );

  const badgeAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: badgeScale.value }],
  }));

  return (
    <View ref={badgeRef} collapsable={false}>
      <Animated.View
        accessible
        accessibilityLabel={isLoading ? 'Coin bakiyesi yükleniyor' : `Coin bakiyesi: ${balance}`}
        style={[styles.badge, badgeAnimatedStyle]}
      >
        <CoinIcon size={25} />
        <Text maxFontSizeMultiplier={1.35} style={styles.value}>
          {isLoading ? '…' : displayBalance}
        </Text>
      </Animated.View>
    </View>
  );
}

const createStyles = (colors) => StyleSheet.create({
  badge: {
    minWidth: 74,
    minHeight: 40,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.shadow,
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 7,
  },
  value: { color: colors.textPrimary, fontSize: 16, fontWeight: '900' },
});
