import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '../../hooks/useAppTheme';
import { FIRST_HABIT_SUGGESTIONS } from '../../constants/habits';
import { radii, spacing, layout } from '../../theme/spacing';
import { typography } from '../../theme/typography';

/** Suggestion chips for a first habit. `selected` highlights one chip; `onSelect(title)` receives its text. */
export default function FirstHabitPicker({ selected = null, onSelect, disabled = false, title, message }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.wrap}>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {message ? <Text style={styles.message}>{message}</Text> : null}
      <View accessibilityRole="radiogroup" style={styles.chips}>
        {FIRST_HABIT_SUGGESTIONS.map((label) => {
          const isSelected = selected === label;
          return (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityLabel={`${label} alışkanlığını seç`}
              accessibilityState={{ selected: isSelected, disabled }}
              disabled={disabled}
              onPress={() => onSelect?.(label)}
              style={({ pressed }) => [
                styles.chip,
                isSelected && styles.chipSelected,
                disabled && { opacity: 0.6 },
                pressed && { opacity: 0.75 },
              ]}
            >
              <Text maxFontSizeMultiplier={1.35} style={[styles.chipText, isSelected && styles.chipTextSelected]}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    wrap: { width: '100%', gap: spacing.sm, alignItems: 'center' },
    title: { ...typography.heading, color: colors.textPrimary, textAlign: 'center' },
    message: { ...typography.body, color: colors.textSecondary, textAlign: 'center' },
    chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm },
    chip: {
      minHeight: layout.minTouchTarget,
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
      borderRadius: radii.round,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    chipSelected: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
    chipText: { ...typography.label, color: colors.textPrimary },
    chipTextSelected: { color: colors.primary, fontWeight: '700' },
  });
