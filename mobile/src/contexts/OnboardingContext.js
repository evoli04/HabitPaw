import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export const ONBOARDING_COMPLETED_KEY = 'habitpaw_onboarding_completed';

const OnboardingContext = createContext({
  onboardingChecked: false,
  hasSeenOnboarding: true,
  completeOnboarding: async () => {},
});

/**
 * Tracks persisted onboarding completion without storing callbacks in navigation params.
 */
export function OnboardingProvider({ children }) {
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

  const completeOnboarding = useCallback(async () => {
    await AsyncStorage.setItem(ONBOARDING_COMPLETED_KEY, 'true').catch(() => undefined);
    setHasSeenOnboarding(true);
  }, []);

  const value = useMemo(
    () => ({ onboardingChecked, hasSeenOnboarding, completeOnboarding }),
    [onboardingChecked, hasSeenOnboarding, completeOnboarding],
  );

  return <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>;
}

export function useOnboarding() {
  return useContext(OnboardingContext);
}
