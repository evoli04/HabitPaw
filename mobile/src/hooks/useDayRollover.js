import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { getDayKey } from '../utils/dayKey';

const CHECK_INTERVAL_MS = 30_000;

/** Refetches everything when the local day changes, so yesterday's check marks do not stay on screen. */
export function useDayRollover() {
  const queryClient = useQueryClient();

  useEffect(() => {
    let dayKey = getDayKey();
    const check = () => {
      const next = getDayKey();
      if (next === dayKey) return;
      dayKey = next;
      queryClient.invalidateQueries();
    };
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    const timer = setInterval(check, CHECK_INTERVAL_MS);
    return () => {
      subscription.remove();
      clearInterval(timer);
    };
  }, [queryClient]);
}
