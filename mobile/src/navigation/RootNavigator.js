import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import LoadingScreen from '../components/common/LoadingScreen';
import { OnboardingProvider, useOnboarding } from '../contexts/OnboardingContext';
import { useAppTheme } from '../hooks/useAppTheme';
import { useAuth } from '../hooks/useAuth';
import AppNavigator from './AppNavigator';
import AuthNavigator from './AuthNavigator';

function RootNavigatorContent() {
  const { session, initializing } = useAuth();
  const { onboardingChecked, hasSeenOnboarding } = useOnboarding();
  const { colors, isDark } = useAppTheme();

  const navigationTheme = {
    ...DefaultTheme,
    dark: isDark,
    colors: {
      ...DefaultTheme.colors,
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
        <AppNavigator key={session.user.id} />
      ) : (
        <AuthNavigator showOnboarding={!hasSeenOnboarding} />
      )}
    </NavigationContainer>
  );
}

export default function RootNavigator() {
  return (
    <OnboardingProvider>
      <RootNavigatorContent />
    </OnboardingProvider>
  );
}
