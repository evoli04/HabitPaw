import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import BadgeToast from '../components/gamification/BadgeToast';
import { feedback } from '../services/feedback';
import { getBadges, getStreak, markBadgesSeen } from '../services/gamificationService';
import { syncStreakRiskReminder } from '../services/notificationService';
import { applyCompleteToStreak } from '../utils/streakState';
import { useCelebration } from './CelebrationContext';

const GamificationContext = createContext(null);

const localDateKey = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

export function GamificationProvider({ children, userId }) {
  const queryClient = useQueryClient();
  const { celebrating } = useCelebration();
  const [toastQueue, setToastQueue] = useState([]);
  const [activeToast, setActiveToast] = useState(null);
  // Badge ids that were already queued, shown or reported seen in this session.
  const knownBadgeIdsRef = useRef(new Set());
  // Badges whose toast the caller will release itself (it may show a popup first).
  const deferredBadgeIdsRef = useRef(new Set());
  const lastActiveDayRef = useRef(localDateKey());

  const streakQuery = useQuery({
    queryKey: ['streak', userId],
    queryFn: getStreak,
    enabled: Boolean(userId),
  });
  const badgesQuery = useQuery({
    queryKey: ['badges', userId],
    queryFn: getBadges,
    enabled: Boolean(userId),
  });

  // Re-plan the evening streak reminder on every streak update (open, complete, undo).
  useEffect(() => {
    if (!userId || !streakQuery.data) return;
    syncStreakRiskReminder(streakQuery.data).catch(() => undefined);
  }, [streakQuery.data, userId]);

  const reportSeen = useCallback(
    (ids) => {
      const list = Array.from(new Set(ids)).filter(Boolean).slice(0, 20);
      if (list.length === 0) return Promise.resolve();
      return markBadgesSeen(list)
        .then(() => queryClient.invalidateQueries({ queryKey: ['badges'] }))
        .catch(() => undefined);
    },
    [queryClient],
  );

  const enqueueBadges = useCallback((badges) => {
    if (!Array.isArray(badges) || badges.length === 0) return;
    const fresh = badges.filter((badge) => badge?.id && !knownBadgeIdsRef.current.has(badge.id));
    if (fresh.length === 0) return;
    fresh.forEach((badge) => knownBadgeIdsRef.current.add(badge.id));
    setToastQueue((prev) => [...prev, ...fresh]);
  }, []);

  /** Badges the user is already being told about elsewhere (milestone popup, badge grid). */
  const markBadgesHandled = useCallback(
    (ids) => {
      const list = (Array.isArray(ids) ? ids : []).filter(Boolean);
      list.forEach((id) => knownBadgeIdsRef.current.add(id));
      return reportSeen(list);
    },
    [reportSeen],
  );

  // Unseen badges from the server (missed completion response, AI-created habits, backfill leftovers).
  useEffect(() => {
    const list = badgesQuery.data?.badges;
    if (!Array.isArray(list)) return;
    const unseen = list.filter(
      (badge) => badge.earned && badge.seen === false && !deferredBadgeIdsRef.current.has(badge.id),
    );
    if (unseen.length > 0) enqueueBadges(unseen);
  }, [badgesQuery.data, enqueueBadges]);

  // Promote the next queued badge once the previous toast finished and no popup is covering the screen.
  useEffect(() => {
    if (activeToast || celebrating || toastQueue.length === 0) return;
    const [next, ...rest] = toastQueue;
    setToastQueue(rest);
    setActiveToast(next);
    feedback.badgeEarned();
    reportSeen([next.id]);
  }, [activeToast, celebrating, reportSeen, toastQueue]);

  const handleToastDone = useCallback(() => setActiveToast(null), []);

  const refreshDaily = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['streak'] });
    queryClient.invalidateQueries({ queryKey: ['habits', 'today'] });
    queryClient.invalidateQueries({ queryKey: ['habits'] });
    queryClient.invalidateQueries({ queryKey: ['progress'] });
  }, [queryClient]);

  // Midnight rollover: when the app returns to the foreground on a new local day, refetch today and the streak.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const today = localDateKey();
      if (today !== lastActiveDayRef.current) {
        lastActiveDayRef.current = today;
        refreshDaily();
      } else {
        queryClient.invalidateQueries({ queryKey: ['streak'] });
      }
    });
    return () => subscription.remove();
  }, [queryClient, refreshDaily]);

  /**
   * Applies the `gamification` block of POST /habits/:id/complete.
   * `handledBadgeIds` are badges already presented by a popup, so they get no toast.
   * With `deferBadges` the caller enqueues the remaining badges itself (after deciding on a popup).
   */
  const applyCompleteResult = useCallback(
    (gamification, { handledBadgeIds = [], deferBadges = false } = {}) => {
      if (!gamification) return;
      queryClient.setQueryData(['streak', userId], (prev) => applyCompleteToStreak(prev, gamification));
      // The coin balance is intentionally not written here: the claim response drives the
      // balance (and its count-up / coin flight); the invalidation below reconciles the bonus.
      const handled = new Set(handledBadgeIds);
      const newBadges = Array.isArray(gamification.newBadges) ? gamification.newBadges : [];
      if (handled.size > 0) markBadgesHandled(Array.from(handled));
      const toastable = newBadges.filter((badge) => !handled.has(badge.id));
      if (deferBadges) {
        toastable.forEach((badge) => deferredBadgeIdsRef.current.add(badge.id));
      } else {
        enqueueBadges(toastable);
      }
      queryClient.invalidateQueries({ queryKey: ['streak'] });
      queryClient.invalidateQueries({ queryKey: ['badges'] });
      queryClient.invalidateQueries({ queryKey: ['coins'] });
    },
    [enqueueBadges, markBadgesHandled, queryClient, userId],
  );

  /** Queues badges that were held back with `deferBadges` (call after any popup decision). */
  const releaseDeferredBadges = useCallback(
    (badges) => {
      const list = Array.isArray(badges) ? badges : [];
      list.forEach((badge) => deferredBadgeIdsRef.current.delete(badge.id));
      enqueueBadges(list);
    },
    [enqueueBadges],
  );

  const invalidateGamification = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['streak'] });
    queryClient.invalidateQueries({ queryKey: ['badges'] });
    queryClient.invalidateQueries({ queryKey: ['coins'] });
  }, [queryClient]);

  const value = useMemo(
    () => ({
      streak: streakQuery.data ?? null,
      streakLoading: streakQuery.isLoading,
      streakError: streakQuery.isError,
      badges: badgesQuery.data ?? null,
      badgesLoading: badgesQuery.isLoading,
      badgesError: badgesQuery.isError,
      refetchBadges: badgesQuery.refetch,
      applyCompleteResult,
      enqueueBadges,
      releaseDeferredBadges,
      markBadgesHandled,
      invalidateGamification,
    }),
    [
      applyCompleteResult,
      badgesQuery.data,
      badgesQuery.isError,
      badgesQuery.isLoading,
      badgesQuery.refetch,
      enqueueBadges,
      invalidateGamification,
      markBadgesHandled,
      releaseDeferredBadges,
      streakQuery.data,
      streakQuery.isError,
      streakQuery.isLoading,
    ],
  );

  return (
    <GamificationContext.Provider value={value}>
      {children}
      {activeToast ? (
        <BadgeToast key={activeToast.id} badge={activeToast} onDone={handleToastDone} />
      ) : null}
    </GamificationContext.Provider>
  );
}

export function useGamification() {
  const value = useContext(GamificationContext);
  if (!value) throw new Error('useGamification, GamificationProvider içinde kullanılmalıdır.');
  return value;
}

export function useStreak() {
  const { streak, streakLoading, streakError } = useGamification();
  return { streak, isLoading: streakLoading, isError: streakError };
}

export function useBadges() {
  const { badges, badgesLoading, badgesError, refetchBadges } = useGamification();
  return { badges, isLoading: badgesLoading, isError: badgesError, refetch: refetchBadges };
}
