import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import LoadingScreen from '../components/common/LoadingScreen';
import { CelebrationProvider } from '../contexts/CelebrationContext';
import { GamificationProvider } from '../contexts/GamificationContext';
import { FeedbackProvider } from '../contexts/FeedbackContext';
import { OnboardingProvider, useOnboarding } from '../contexts/OnboardingContext';
import { useAppTheme } from '../hooks/useAppTheme';
import { useAuth } from '../hooks/useAuth';
import AppNavigator from './AppNavigator';
import AuthNavigator from './AuthNavigator';

function RootNavigatorContent() {
  const { session, initializing } = useAuth();
  const { onboardingChecked, hasSeenOnboarding } = useOnboarding();
  const { colors, isDark } = useAppTheme();

  const baseTheme = isDark ? DarkTheme : DefaultTheme;
  const navigationTheme = {
    ...baseTheme,
    dark: isDark,
    colors: {
      ...baseTheme.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.surface,
      text: colors.textPrimary,
      border: colors.border,
      notification: colors.danger,
    },
  };

  if (initializing || !onboardingChecked) {
    return <LoadingScreen message="Oturum kontrol ediliyor…" />;
  }

  return (
    <NavigationContainer theme={navigationTheme}>
      {session ? (
        <CelebrationProvider key={session.user.id} userId={session.user.id}>
          <GamificationProvider userId={session.user.id}>
            <AppNavigator key={session.user.id} />
          </GamificationProvider>
        </CelebrationProvider>
      ) : (
        <AuthNavigator showOnboarding={!hasSeenOnboarding} />
      )}
    </NavigationContainer>
  );
}

export default function RootNavigator() {
  return (
    <FeedbackProvider>
      <OnboardingProvider>
        <RootNavigatorContent />
      </OnboardingProvider>
    </FeedbackProvider>
  );
}
