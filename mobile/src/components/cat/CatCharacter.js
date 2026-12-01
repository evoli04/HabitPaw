import { useSafeIsFocused } from '../../hooks/useSafeIsFocused';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Image, Text, useWindowDimensions, View } from 'react-native';
import { useOptionalShop } from '../../contexts/ShopContext';
import { useAppTheme } from '../../hooks/useAppTheme';
import { createStyles } from './CatCharacter.styles';

const moodImages = {
  neutral: require('../../../assets/cats/cat.png'),
  sad: require('../../../assets/cats/sadcat.png'),
  sleepy: require('../../../assets/cats/sleepingcat.png'),
  happy: require('../../../assets/cats/happycat.png'),
  excited: require('../../../assets/cats/celebratingcat.png'),
};

function CatCharacter({ mood = 'neutral', size = 'large', animated = true, prominent = false }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const isFocused = useSafeIsFocused();
  const equippedItem = useOptionalShop()?.equippedItem ?? null;
  const [reduceMotion, setReduceMotion] = useState(false);
  const isSmall = size === 'small';
  const { width, height } = useWindowDimensions();
  const responsiveSize = prominent
    ? Math.min(width * 0.92, height * 0.42, 390)
    : Math.min(width * 0.68, 300);
  const imageSize = isSmall ? 88 : responsiveSize;
  const accessoryScale = imageSize / 88;
  const translateY = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;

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
    if (!animated || !isFocused || reduceMotion) {
      translateY.stopAnimation();
      scale.stopAnimation();
      translateY.setValue(0);
      scale.setValue(1);
      return undefined;
    }

    const floatingAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(translateY, {
          toValue: -5,
          duration: 2100,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration: 2100,
          useNativeDriver: true,
        }),
      ]),
    );

    const breathingAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(scale, {
          toValue: 1.02,
          duration: 1900,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 1,
          duration: 1900,
          useNativeDriver: true,
        }),
      ]),
    );

    const animation = Animated.parallel([floatingAnimation, breathingAnimation]);
    animation.start();

    return () => {
      animation.stop();
      translateY.stopAnimation();
      scale.stopAnimation();
    };
  }, [animated, isFocused, reduceMotion, scale, translateY]);

  return (
    <View
      style={[
        styles.stage,
        isSmall
          ? styles.smallStage
          : { width: responsiveSize + 12, height: responsiveSize + 12 },
      ]}
    >
      {(mood === 'happy' || mood === 'excited') && !isSmall ? (
        <>
          <Text style={[styles.star, styles.starLeft]}>✦</Text>
          <Text style={[styles.star, styles.starRight]}>✦</Text>
          <Text style={[styles.star, styles.starTop]}>✧</Text>
        </>
      ) : null}
      <Animated.View style={{ transform: [{ translateY }, { scale }] }}>
        <View style={{ width: imageSize, height: imageSize }}>
          <Image
            accessibilityRole="image"
            accessibilityLabel={`HabitPaw kedisi: ${mood}`}
            source={moodImages[mood] || moodImages.neutral}
            resizeMode="contain"
            style={[
              styles.image,
              isSmall
                ? styles.smallImage
                : { width: responsiveSize, height: responsiveSize },
            ]}
          />
          {equippedItem?.image && equippedItem.previewStyle ? (
            <Image
              source={equippedItem.image}
              resizeMode="contain"
              accessibilityElementsHidden
              importantForAccessibility="no"
              style={{
                position: 'absolute',
                zIndex: 3,
                left: (equippedItem.previewStyle.left ?? 0) * accessoryScale,
                top: (equippedItem.previewStyle.top ?? 0) * accessoryScale,
                width: (equippedItem.previewStyle.width ?? 0) * accessoryScale,
                height: (equippedItem.previewStyle.height ?? 0) * accessoryScale,
              }}
            />
          ) : null}
        </View>
      </Animated.View>
    </View>
  );
}

export default memo(CatCharacter);
