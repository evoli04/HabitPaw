import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import CelebrationPopup from '../components/celebration/CelebrationPopup';
import { feedback } from '../services/feedback';

const DAY_CELEBRATION_PREFIX = 'habitpaw_day_celebrated';

const CelebrationContext = createContext(null);

function getLocalTodayKey() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function getDayCelebrationKey(userId) {
  return `${DAY_CELEBRATION_PREFIX}:${userId || 'anon'}:${getLocalTodayKey()}`;
}

export function CelebrationProvider({ children, userId }) {
  const [celebration, setCelebration] = useState(null);
  const triggeredKeysRef = useRef(new Set());

  useEffect(() => {
    let mounted = true;
    const dayKey = getDayCelebrationKey(userId);
    AsyncStorage.getItem(dayKey)
      .then((value) => {
        if (mounted && value === '1') {
          triggeredKeysRef.current.add(dayKey);
        }
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, [userId]);

  const closeCelebration = useCallback(() => {
    setCelebration(null);
  }, []);

  /**
   * Triggers the full-screen celebration modal from a single entry point.
   * Supports `{ type: 'day-complete', todayCoins }` now; `streak-milestone` will be connected in step 3.
   */
  const celebrate = useCallback(
    async (payload) => {
      if (!payload?.type) return false;

      if (payload.type === 'day-complete') {
        const dayKey = getDayCelebrationKey(userId);
        if (triggeredKeysRef.current.has(dayKey)) {
          return false;
        }
        triggeredKeysRef.current.add(dayKey);
        try {
          const alreadyCelebrated = await AsyncStorage.getItem(dayKey);
          if (alreadyCelebrated === '1') {
            return false;
          }
          await AsyncStorage.setItem(dayKey, '1');
        } catch (error) {
          if (__DEV__) console.warn('Günlük kutlama durumu kaydedilemedi.', error?.message ?? error);
        }
        feedback.celebration();
        setCelebration({
          type: 'day-complete',
          todayCoins: typeof payload.todayCoins === 'number' ? payload.todayCoins : null,
        });
        return true;
      }

      // streak-milestone will be connected in step 3.
      if (payload.type === 'streak-milestone') {
        feedback.celebration();
        setCelebration({
          type: 'streak-milestone',
          days: typeof payload.days === 'number' ? payload.days : null,
          title: payload.title ?? null,
          message: payload.message ?? null,
        });
        return true;
      }

      return false;
    },
    [userId],
  );

  const value = useMemo(
    () => ({
      celebrate,
      closeCelebration,
    }),
    [celebrate, closeCelebration],
  );

  return (
    <CelebrationContext.Provider value={value}>
      {children}
      <CelebrationPopup
        visible={Boolean(celebration)}
        type={celebration?.type}
        todayCoins={celebration?.todayCoins}
        days={celebration?.days}
        customTitle={celebration?.title}
        customMessage={celebration?.message}
        onClose={closeCelebration}
      />
    </CelebrationContext.Provider>
  );
}

export function useCelebration() {
  const value = useContext(CelebrationContext);
  if (!value) throw new Error('useCelebration, CelebrationProvider içinde kullanılmalıdır.');
  return value;
}
