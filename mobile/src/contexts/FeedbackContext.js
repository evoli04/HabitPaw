import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { feedback } from '../services/feedback';

const SOUND_PREFERENCE_KEY = 'habitpaw_sound_enabled';
const HAPTICS_PREFERENCE_KEY = 'habitpaw_haptics_enabled';

const FeedbackContext = createContext(null);

function parseBooleanPreference(storedValue) {
  if (storedValue === 'false') return false;
  if (storedValue === 'true') return true;
  return true;
}

export function FeedbackProvider({ children }) {
  const [soundEnabled, setSoundEnabledState] = useState(true);
  const [hapticsEnabled, setHapticsEnabledState] = useState(true);

  useEffect(() => {
    let mounted = true;
    feedback.init();

    Promise.all([
      AsyncStorage.getItem(SOUND_PREFERENCE_KEY),
      AsyncStorage.getItem(HAPTICS_PREFERENCE_KEY),
    ])
      .then(([storedSound, storedHaptics]) => {
        if (!mounted) return;
        const nextSound = parseBooleanPreference(storedSound);
        const nextHaptics = parseBooleanPreference(storedHaptics);
        setSoundEnabledState(nextSound);
        setHapticsEnabledState(nextHaptics);
        feedback.setSoundEnabled(nextSound);
        feedback.setHapticsEnabled(nextHaptics);
      })
      .catch((error) => {
        if (__DEV__) console.warn('Geri bildirim tercihleri okunamadı.', error?.message ?? error);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const setSoundEnabled = useCallback(async (nextValue) => {
    const enabled = Boolean(nextValue);
    setSoundEnabledState(enabled);
    feedback.setSoundEnabled(enabled);
    if (enabled) {
      feedback.playSampleSound();
    }
    feedback.selection();
    try {
      await AsyncStorage.setItem(SOUND_PREFERENCE_KEY, String(enabled));
    } catch (error) {
      if (__DEV__) console.warn('Ses tercihi kaydedilemedi.', error?.message ?? error);
    }
  }, []);

  const setHapticsEnabled = useCallback(async (nextValue) => {
    const enabled = Boolean(nextValue);
    setHapticsEnabledState(enabled);
    feedback.setHapticsEnabled(enabled);
    if (enabled) {
      feedback.playSampleHaptic();
    }
    try {
      await AsyncStorage.setItem(HAPTICS_PREFERENCE_KEY, String(enabled));
    } catch (error) {
      if (__DEV__) console.warn('Titreşim tercihi kaydedilemedi.', error?.message ?? error);
    }
  }, []);

  const value = useMemo(
    () => ({
      soundEnabled,
      hapticsEnabled,
      setSoundEnabled,
      setHapticsEnabled,
      feedback,
    }),
    [hapticsEnabled, setHapticsEnabled, setSoundEnabled, soundEnabled],
  );

  return <FeedbackContext.Provider value={value}>{children}</FeedbackContext.Provider>;
}

export function useFeedback() {
  const value = useContext(FeedbackContext);
  if (!value) throw new Error('useFeedback, FeedbackProvider içinde kullanılmalıdır.');
  return value;
}
