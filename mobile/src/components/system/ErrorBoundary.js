import { Component } from 'react';
import { Appearance, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { darkColors, lightColors } from '../../theme/colors';
import { radii, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    if (__DEV__) {
      console.error('[ErrorBoundary]', error, info?.componentStack);
    }
  }

  handleReset = () => {
    this.setState({ hasError: false });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isDark = Appearance.getColorScheme() === 'dark';
    const colors = isDark ? darkColors : lightColors;

    return (
      <View
        accessibilityRole="alert"
        style={[styles.container, { backgroundColor: colors.background }]}
      >
        <Image
          source={require('../../../assets/cats/sadcat.png')}
          resizeMode="contain"
          accessibilityRole="image"
          accessibilityLabel="Üzgün HabitPaw kedisi"
          style={styles.image}
        />
        <Text style={[styles.title, { color: colors.textPrimary }]}>Bir şeyler ters gitti</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Beklenmeyen bir hata oluştu. Uygulamayı yeniden başlatmayı deneyebilirsin.
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tekrar dene"
          onPress={this.handleReset}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: colors.primaryButton },
            pressed && { opacity: 0.8 },
          ]}
        >
          <Text style={[styles.buttonText, { color: colors.onPrimary }]}>Tekrar dene</Text>
        </Pressable>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.md,
  },
  image: {
    width: 180,
    height: 180,
    borderRadius: 32,
  },
  title: {
    ...typography.title,
    textAlign: 'center',
  },
  subtitle: {
    ...typography.body,
    textAlign: 'center',
    maxWidth: 320,
  },
  button: {
    minHeight: 52,
    minWidth: 180,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    borderRadius: radii.md,
    marginTop: spacing.sm,
  },
  buttonText: {
    ...typography.subtitle,
  },
});
