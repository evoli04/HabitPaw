import { useSafeIsFocused } from '../../hooks/useSafeIsFocused';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Modal,
  Pressable,
  Text,
  View,
} from 'react-native';
import { useAppTheme } from '../../hooks/useAppTheme';
import CoinIcon from '../coins/CoinIcon';
import { createStyles } from './CelebrationPopup.styles';

function CelebrationPopup({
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
  const progressRef = useRef(null);
  if (!progressRef.current) {
    progressRef.current = new Animated.Value(0);
  }
  const progress = progressRef.current;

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
    if (!visible) {
      progress.stopAnimation();
      progress.setValue(0);
      return undefined;
    }

    if (!isFocused || reduceMotion) {
      progress.stopAnimation();
      progress.setValue(1);
      return undefined;
    }

    progress.stopAnimation();
    progress.setValue(0);

    const entrance = Animated.timing(progress, {
      toValue: 1,
      duration: 320,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });

    entrance.start();
    return () => {
      entrance.stop();
    };
  }, [isFocused, progress, reduceMotion, visible]);

  const cardAnimatedStyle = useMemo(
    () => ({
      opacity: progress.interpolate({
        inputRange: [0, 0.65, 1],
        outputRange: [0, 1, 1],
        extrapolate: 'clamp',
      }),
      transform: [
        {
          translateY: progress.interpolate({
            inputRange: [0, 1],
            outputRange: [18, 0],
          }),
        },
        {
          scale: progress.interpolate({
            inputRange: [0, 0.75, 1],
            outputRange: [0.82, 1.03, 1],
          }),
        },
      ],
    }),
    [progress],
  );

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
        <Animated.View style={[styles.card, cardAnimatedStyle]}>
          <Text style={[styles.confetti, styles.confettiLeft]}>✦</Text>
          <Text style={[styles.confetti, styles.confettiRight]}>★</Text>
          <Text style={[styles.confetti, styles.confettiTop]}>✧</Text>
          <Image
            source={require('../../../assets/cats/celebratingcat.png')}
            resizeMode="contain"
            style={styles.cat}
          />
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
                    <ActivityIndicator color={colors.onPrimary} />
                  ) : (
                    <>
                      <CoinIcon size={30} />
                      <Text maxFontSizeMultiplier={1.35} selectable={false} style={styles.claimButtonText}>
                        {claimLabel}
                      </Text>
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
                  <Text maxFontSizeMultiplier={1.35} selectable={false} style={styles.dismissButtonText}>
                    Şimdi değil
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

export default memo(CelebrationPopup);
