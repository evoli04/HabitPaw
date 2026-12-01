import { useSafeIsFocused } from '../../hooks/useSafeIsFocused';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Image, Modal, Pressable, Text, View } from 'react-native';
import { useAppTheme } from '../../hooks/useAppTheme';
import CoinIcon from '../coins/CoinIcon';
import { createStyles } from './CelebrationPopup.styles';

export default function CelebrationPopup({
  visible,
  habitTitle,
  rewardAmount,
  claimedResult = null,
  claiming = false,
  onClaim,
  onClose,
}) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const isFocused = useSafeIsFocused();
  const [reduceMotion, setReduceMotion] = useState(false);
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.72)).current;
  const translateY = useRef(new Animated.Value(24)).current;
  const rotate = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      setReduceMotion(Boolean(enabled));
    });
    return () => {
      mounted = false;
      subscription?.remove?.();
    };
  }, []);

  useEffect(() => {
    if (!visible) return undefined;

    if (!isFocused || reduceMotion) {
      opacity.setValue(1);
      scale.setValue(1);
      translateY.setValue(0);
      rotate.setValue(0);
      return undefined;
    }

    opacity.setValue(0);
    scale.setValue(0.72);
    translateY.setValue(24);
    rotate.setValue(0);

    const entrance = Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, friction: 5, tension: 80, useNativeDriver: true }),
      Animated.spring(translateY, { toValue: 0, friction: 6, tension: 70, useNativeDriver: true }),
    ]);
    const celebration = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(translateY, { toValue: -10, duration: 320, useNativeDriver: true }),
          Animated.timing(rotate, { toValue: 1, duration: 320, useNativeDriver: true }),
        ]),
        Animated.parallel([
          Animated.timing(translateY, { toValue: 0, duration: 320, useNativeDriver: true }),
          Animated.timing(rotate, { toValue: 0, duration: 320, useNativeDriver: true }),
        ]),
      ]),
    );

    entrance.start(({ finished }) => {
      if (finished) celebration.start();
    });
    return () => {
      entrance.stop();
      celebration.stop();
    };
  }, [isFocused, opacity, reduceMotion, rotate, scale, translateY, visible]);

  const rotation = rotate.interpolate({
    inputRange: [0, 1],
    outputRange: ['-2deg', '2deg'],
  });

  const isClaimed = Boolean(claimedResult);
  const alreadyClaimed = Boolean(claimedResult?.alreadyClaimed || (isClaimed && claimedResult.awarded <= 0));
  const titleText = !isClaimed
    ? 'Harika iş! 🎉'
    : alreadyClaimed
      ? 'Ödül zaten alındı'
      : `+${claimedResult.awarded} Coin! 🎉`;
  const messageText = !isClaimed
    ? habitTitle
      ? `“${habitTitle}” tamamlandı.`
      : 'Alışkanlığını tamamladın.'
    : alreadyClaimed
      ? 'Bu alışkanlığın bugünkü coin ödülünü daha önce toplamıştın.'
      : `Ödülün hesabına eklendi. Güncel bakiyen: ${claimedResult.balance} coin.`;
  const claimLabel = rewardAmount != null ? `${rewardAmount} Coin Al` : 'Ödülü Al';

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={claiming ? undefined : onClose}>
      <View style={styles.backdrop}>
        <Animated.View style={[styles.card, { opacity, transform: [{ translateY }, { scale }] }]}>
          <Text style={[styles.confetti, styles.confettiLeft]}>✦</Text>
          <Text style={[styles.confetti, styles.confettiRight]}>★</Text>
          <Text style={[styles.confetti, styles.confettiTop]}>✧</Text>
          <Animated.View style={{ transform: [{ rotate: rotation }] }}>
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
            <Text style={styles.hint}>Paw seninle gurur duyuyor!</Text>
            {isClaimed ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Kutlama penceresini kapat"
                onPress={onClose}
                style={({ pressed }) => [styles.claimButton, pressed && styles.claimButtonPressed]}
              >
                <Text selectable={false} style={styles.claimButtonText}>Tamam</Text>
              </Pressable>
            ) : (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={claimLabel}
                  disabled={claiming}
                  onPress={onClaim}
                  style={({ pressed }) => [styles.claimButton, pressed && styles.claimButtonPressed]}
                >
                  {claiming ? (
                    <ActivityIndicator color={colors.white} />
                  ) : (
                    <>
                      <CoinIcon size={30} />
                      <Text selectable={false} style={styles.claimButtonText}>{claimLabel}</Text>
                    </>
                  )}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Şimdi değil"
                  disabled={claiming}
                  onPress={onClose}
                  style={({ pressed }) => [styles.dismissButton, pressed && styles.dismissButtonPressed]}
                >
                  <Text selectable={false} style={styles.dismissButtonText}>Şimdi değil</Text>
                </Pressable>
              </>
            )}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
