import { useMemo } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated from 'react-native-reanimated';
import { useAppTheme } from '../../hooks/useAppTheme';
import { usePressScale } from '../../hooks/usePressScale';
import { createStyles } from './HabitActionButton.styles';

export default function HabitActionButton({
  title,
  onPress,
  loading = false,
  disabled = false,
  variant = 'primary',
  accessibilityLabel,
  icon,
  style,
}) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const unavailable = disabled || loading;
  const { onPressIn, onPressOut, animatedStyle } = usePressScale(unavailable, 0.97);
  const contentColor =
    variant === 'outline' || variant === 'ghost'
      ? colors.primary
      : variant === 'secondary'
        ? colors.onSecondary
        : variant === 'danger'
          ? colors.onDanger
          : colors.onPrimary;

  return (
    <Animated.View style={[animatedStyle, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel || title}
        disabled={unavailable}
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        style={({ pressed }) => [
          styles.touchable,
          variant !== 'primary' && styles[variant],
          unavailable && styles.disabled,
          pressed && !unavailable && styles.pressed,
        ]}
      >
        {variant === 'primary' && !unavailable ? (
          <LinearGradient
            pointerEvents="none"
            colors={[colors.primaryButton, colors.primaryButtonEnd]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        <View pointerEvents="none" style={styles.base}>
          {loading ? (
            <ActivityIndicator color={contentColor} />
          ) : (
            <>
              {icon ? <Ionicons name={icon} size={20} color={contentColor} /> : null}
              <Text selectable={false} style={[styles.text, variant !== 'primary' && styles[`${variant}Text`]]}>
                {title}
              </Text>
            </>
          )}
        </View>
      </Pressable>
    </Animated.View>
  );
}
