import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { useCallback, useEffect, useState } from 'react';
import LoadingScreen from '../components/common/LoadingScreen';
import { useAppTheme } from '../hooks/useAppTheme';
import { useAuth } from '../hooks/useAuth';
import { ONBOARDING_COMPLETED_KEY } from '../screens/onboarding/OnboardingScreen';
import AppNavigator from './AppNavigator';
import AuthNavigator from './AuthNavigator';

export default function RootNavigator() {
  const { session, initializing } = useAuth();
  const { colors, isDark } = useAppTheme();
  const [onboardingChecked, setOnboardingChecked] = useState(false);
  const [hasSeenOnboarding, setHasSeenOnboarding] = useState(true);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(ONBOARDING_COMPLETED_KEY)
      .then((value) => {
        if (mounted) {
          setHasSeenOnboarding(value === 'true');
        }
      })
      .catch(() => {
        if (mounted) setHasSeenOnboarding(true);
      })
      .finally(() => {
        if (mounted) setOnboardingChecked(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleCompleteOnboarding = useCallback(() => {
    setHasSeenOnboarding(true);
  }, []);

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
        <AuthNavigator
          showOnboarding={!hasSeenOnboarding}
          onCompleteOnboarding={handleCompleteOnboarding}
        />
      )}
    </NavigationContainer>
  );
}
