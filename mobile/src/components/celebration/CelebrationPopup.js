import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useMotionReduced } from '../../hooks/useMotionReduced';
import { usePressScale } from '../../hooks/usePressScale';
import { useSafeIsFocused } from '../../hooks/useSafeIsFocused';
import CoinIcon from '../coins/CoinIcon';
import { createStyles } from './CelebrationPopup.styles';

const CONFETTI_SPECS = [
  { dx: -148, peakY: -125, fallY: 220, spin: -260, delay: 0, duration: 1320, w: 9, h: 6, round: false, colorIdx: 0 },
  { dx: -116, peakY: -155, fallY: 260, spin: 310, delay: 30, duration: 1400, w: 8, h: 8, round: true, colorIdx: 1 },
  { dx: -82, peakY: -135, fallY: 195, spin: -190, delay: 55, duration: 1250, w: 10, h: 6, round: false, colorIdx: 2 },
  { dx: -48, peakY: -165, fallY: 280, spin: 240, delay: 15, duration: 1450, w: 7, h: 7, round: true, colorIdx: 3 },
  { dx: -18, peakY: -140, fallY: 235, spin: -300, delay: 75, duration: 1300, w: 9, h: 5, round: false, colorIdx: 4 },
  { dx: 16, peakY: -170, fallY: 270, spin: 280, delay: 25, duration: 1420, w: 8, h: 8, round: true, colorIdx: 5 },
  { dx: 52, peakY: -138, fallY: 215, spin: -220, delay: 65, duration: 1280, w: 10, h: 6, round: false, colorIdx: 6 },
  { dx: 88, peakY: -158, fallY: 265, spin: 340, delay: 10, duration: 1440, w: 7, h: 7, round: true, colorIdx: 7 },
  { dx: 122, peakY: -128, fallY: 205, spin: -270, delay: 50, duration: 1340, w: 9, h: 6, round: false, colorIdx: 0 },
  { dx: 154, peakY: -145, fallY: 245, spin: 220, delay: 85, duration: 1380, w: 8, h: 8, round: true, colorIdx: 1 },
  { dx: -134, peakY: -92, fallY: 290, spin: 210, delay: 95, duration: 1360, w: 7, h: 7, round: true, colorIdx: 2 },
  { dx: -98, peakY: -110, fallY: 240, spin: -280, delay: 40, duration: 1260, w: 9, h: 6, round: false, colorIdx: 3 },
  { dx: -64, peakY: -98, fallY: 300, spin: 295, delay: 110, duration: 1390, w: 8, h: 5, round: false, colorIdx: 4 },
  { dx: -28, peakY: -118, fallY: 255, spin: -180, delay: 60, duration: 1240, w: 8, h: 8, round: true, colorIdx: 5 },
  { dx: 8, peakY: -102, fallY: 310, spin: 250, delay: 120, duration: 1370, w: 9, h: 6, round: false, colorIdx: 6 },
  { dx: 42, peakY: -115, fallY: 248, spin: -310, delay: 35, duration: 1290, w: 7, h: 7, round: true, colorIdx: 7 },
  { dx: 74, peakY: -94, fallY: 295, spin: 270, delay: 100, duration: 1380, w: 10, h: 5, round: false, colorIdx: 1 },
  { dx: 108, peakY: -108, fallY: 260, spin: -230, delay: 70, duration: 1310, w: 8, h: 8, round: true, colorIdx: 2 },
  { dx: 140, peakY: -88, fallY: 285, spin: 320, delay: 115, duration: 1350, w: 9, h: 6, round: false, colorIdx: 4 },
  { dx: -4, peakY: -152, fallY: 210, spin: -245, delay: 45, duration: 1270, w: 8, h: 5, round: false, colorIdx: 6 },
];

function ConfettiParticle({ spec, color, reduceMotionConfig }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = 0;
    progress.value = withDelay(
      spec.delay,
      withTiming(1, {
        duration: spec.duration,
        easing: Easing.out(Easing.quad),
        reduceMotion: reduceMotionConfig,
      }),
    );
  }, [progress, reduceMotionConfig, spec.delay, spec.duration]);

  const animatedStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const translateX = interpolate(t, [0, 0.35, 1], [0, spec.dx * 0.72, spec.dx], Extrapolation.CLAMP);
    const translateY = interpolate(t, [0, 0.28, 1], [0, spec.peakY, spec.fallY], Extrapolation.CLAMP);
    const rotate = `${interpolate(t, [0, 1], [0, spec.spin], Extrapolation.CLAMP)}deg`;
    const scale = interpolate(t, [0, 0.14, 0.85, 1], [0.35, 1.08, 1, 0.75], Extrapolation.CLAMP);
    const opacity = interpolate(t, [0, 0.08, 0.72, 1], [0, 1, 1, 0], Extrapolation.CLAMP);

    return {
      opacity,
      transform: [{ translateX }, { translateY }, { rotate }, { scale }],
    };
  });

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: '50%',
          top: '28%',
          width: spec.w,
          height: spec.h,
          borderRadius: spec.round ? spec.w / 2 : 2,
          backgroundColor: color,
          elevation: 26,
        },
        animatedStyle,
      ]}
    />
  );
}

function ConfettiBurst({ colors, reduceMotionConfig, onDone }) {
  const palette = useMemo(
    () => [
      colors.primary,
      colors.coinGold,
      '#4ADE80',
      '#F472B6',
      colors.secondary,
      colors.accent,
      '#86EFAC',
      '#FB7185',
    ],
    [colors.accent, colors.coinGold, colors.primary, colors.secondary],
  );

  useEffect(() => {
    const timer = setTimeout(onDone, 1550);
    return () => clearTimeout(timer);
  }, [onDone]);

  return (
    <View pointerEvents="none" style={confettiStyles.container}>
      {CONFETTI_SPECS.map((spec, idx) => (
        <ConfettiParticle
          key={idx}
          spec={spec}
          color={palette[spec.colorIdx % palette.length]}
          reduceMotionConfig={reduceMotionConfig}
        />
      ))}
    </View>
  );
}

const confettiStyles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 20,
    elevation: 25,
  },
});

function CelebrationPopup({
  visible,
  type = 'day-complete',
  todayCoins = null,
  days = null,
  customTitle = null,
  customMessage = null,
  onClose,
}) {
  const { colors } = useAppTheme();
  const { reduced, reduceMotionConfig } = useMotionReduced();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const isFocused = useSafeIsFocused();
  const { onPressIn, onPressOut, animatedStyle: buttonPressStyle } = usePressScale(false, 0.97);

  const [modalVisible, setModalVisible] = useState(visible);
  const [showConfetti, setShowConfetti] = useState(false);
  const closingRef = useRef(false);
  const closeSafetyRef = useRef(null);

  const backdropOpacity = useSharedValue(0);
  const cardOpacity = useSharedValue(0);
  const cardScale = useSharedValue(0.85);
  const catScale = useSharedValue(1);

  const finalizeClose = useCallback(() => {
    if (closeSafetyRef.current) {
      clearTimeout(closeSafetyRef.current);
      closeSafetyRef.current = null;
    }
    closingRef.current = false;
    setShowConfetti(false);
    setModalVisible(false);
    onClose?.();
  }, [onClose]);

  useEffect(() => () => {
    if (closeSafetyRef.current) {
      clearTimeout(closeSafetyRef.current);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      closingRef.current = false;
      setModalVisible(true);

      if (reduced || !isFocused) {
        setShowConfetti(false);
        backdropOpacity.value = 1;
        cardOpacity.value = 1;
        cardScale.value = 1;
        catScale.value = 1;
        return;
      }

      setShowConfetti(true);
      backdropOpacity.value = 0;
      cardOpacity.value = 0;
      cardScale.value = 0.85;
      catScale.value = 0.88;

      backdropOpacity.value = withTiming(1, {
        duration: 220,
        easing: Easing.out(Easing.cubic),
        reduceMotion: reduceMotionConfig,
      });
      cardOpacity.value = withTiming(1, {
        duration: 180,
        easing: Easing.out(Easing.cubic),
        reduceMotion: reduceMotionConfig,
      });
      cardScale.value = withSpring(1, {
        damping: 14,
        stiffness: 280,
        mass: 0.75,
        reduceMotion: reduceMotionConfig,
      });
      catScale.value = withDelay(
        80,
        withSequence(
          withSpring(1.08, {
            damping: 10,
            stiffness: 320,
            mass: 0.65,
            reduceMotion: reduceMotionConfig,
          }),
          withSpring(1, {
            damping: 12,
            stiffness: 260,
            mass: 0.7,
            reduceMotion: reduceMotionConfig,
          }),
        ),
      );
    } else if (modalVisible && !closingRef.current) {
      setShowConfetti(false);
      setModalVisible(false);
    }
  }, [
    backdropOpacity,
    cardOpacity,
    cardScale,
    catScale,
    isFocused,
    modalVisible,
    reduceMotionConfig,
    reduced,
    visible,
  ]);

  const handleRequestClose = useCallback(() => {
    if (closingRef.current) return;

    if (reduced) {
      finalizeClose();
      return;
    }

    closingRef.current = true;
    setShowConfetti(false);

    backdropOpacity.value = withTiming(0, {
      duration: 160,
      easing: Easing.out(Easing.quad),
      reduceMotion: reduceMotionConfig,
    });
    cardOpacity.value = withTiming(0, {
      duration: 150,
      easing: Easing.out(Easing.quad),
      reduceMotion: reduceMotionConfig,
    });
    cardScale.value = withTiming(
      0.88,
      {
        duration: 160,
        easing: Easing.out(Easing.quad),
        reduceMotion: reduceMotionConfig,
      },
      () => {
        'worklet';
        scheduleOnRN(finalizeClose);
      },
    );

    closeSafetyRef.current = setTimeout(finalizeClose, 240);
  }, [backdropOpacity, cardOpacity, cardScale, finalizeClose, reduceMotionConfig, reduced]);

  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const cardAnimatedStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.value,
    transform: [{ scale: cardScale.value }],
  }));

  const catAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: catScale.value }],
  }));

  // streak-milestone will be connected in step 3.
  const isStreakMilestone = type === 'streak-milestone';
  const titleText =
    customTitle ||
    (isStreakMilestone
      ? days != null
        ? `${days} Günlük Seri! 🔥`
        : 'Harika Seri! 🔥'
      : 'Günün tamamlandı! 🎉');
  const messageText =
    customMessage ||
    (isStreakMilestone
      ? 'Düzenli adımlarınla büyük bir seri yakaladın.'
      : 'Bugünkü tüm alışkanlıklarını tamamladın.');
  const showTodayCoins = !isStreakMilestone && typeof todayCoins === 'number' && todayCoins > 0;

  return (
    <Modal visible={modalVisible} transparent animationType="none" onRequestClose={handleRequestClose}>
      <Animated.View style={[styles.backdrop, backdropAnimatedStyle]}>
        <Animated.View style={[styles.card, cardAnimatedStyle]}>
          <Animated.View style={catAnimatedStyle}>
            <Image
              source={require('../../../assets/cats/celebratingcat.png')}
              resizeMode="contain"
              style={styles.cat}
            />
          </Animated.View>
          <View style={styles.copy}>
            <Text style={styles.title}>{titleText}</Text>
            <Text numberOfLines={3} style={styles.message}>
              {messageText}
            </Text>
            {showTodayCoins ? (
              <View style={styles.coinPill}>
                <CoinIcon size={24} />
                <Text maxFontSizeMultiplier={1.35} style={styles.coinPillText}>
                  Bugün +{todayCoins} Coin kazandın
                </Text>
              </View>
            ) : null}
            <Text style={styles.hint}>Paw seninle gurur duyuyor!</Text>
            <Animated.View style={buttonPressStyle}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Kutlama penceresini kapat"
                onPress={handleRequestClose}
                onPressIn={onPressIn}
                onPressOut={onPressOut}
                style={({ pressed }) => [styles.claimButton, pressed && styles.claimButtonPressed]}
              >
                <Text maxFontSizeMultiplier={1.35} selectable={false} style={styles.claimButtonText}>
                  Tamam
                </Text>
              </Pressable>
            </Animated.View>
          </View>
          {showConfetti && !reduced ? (
            <ConfettiBurst
              colors={colors}
              reduceMotionConfig={reduceMotionConfig}
              onDone={() => setShowConfetti(false)}
            />
          ) : null}
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

export default memo(CelebrationPopup);
