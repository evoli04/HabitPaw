import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import CoinFlightOverlay from '../components/coins/CoinFlightOverlay';
import { useMotionReduced } from '../hooks/useMotionReduced';
import { claimHabitReward, getWallet } from '../services/coinService';

const LEGACY_COIN_PREFIXES = ['habitpaw_coin_balance', 'habitpaw_coin_claims'];
let legacyCoinsCleaned = false;

// Kept solely for backwards compatibility with legacy callers; UI reads server habitReward.
export const HABIT_REWARD = 30;

const CoinContext = createContext(null);

const localTodayKey = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

function measureWithTimeout(measureFn, timeoutMs = 45) {
  if (typeof measureFn !== 'function') return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    try {
      measureFn((result) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(result ?? null);
        }
      });
    } catch {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    }
  });
}

export function CoinProvider({ children, userId }) {
  const queryClient = useQueryClient();
  const { reduced } = useMotionReduced();
  const [sessionClaimKeys, setSessionClaimKeys] = useState([]);
  const [heldBalance, setHeldBalance] = useState(null);
  const [flights, setFlights] = useState([]);
  const [overlayOrigin, setOverlayOrigin] = useState({ x: 0, y: 0 });
  const overlayRef = useRef(null);
  const badgeMeasureRef = useRef(null);
  const holdTimerRef = useRef(null);
  const flightCounterRef = useRef(0);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const releaseCoinHold = useCallback(() => {
    clearHoldTimer();
    setHeldBalance(null);
  }, [clearHoldTimer]);

  useEffect(() => () => clearHoldTimer(), [clearHoldTimer]);

  useEffect(() => {
    if (legacyCoinsCleaned) return;
    legacyCoinsCleaned = true;
    AsyncStorage.getAllKeys()
      .then((keys) => {
        const legacyKeys = keys.filter((key) =>
          LEGACY_COIN_PREFIXES.some((prefix) => key.startsWith(prefix)),
        );
        if (legacyKeys.length > 0) {
          return AsyncStorage.multiRemove(legacyKeys);
        }
        return undefined;
      })
      .catch(() => undefined);
  }, []);

  const walletQuery = useQuery({
    queryKey: ['coins', userId],
    queryFn: getWallet,
    enabled: Boolean(userId),
  });

  const claimMutation = useMutation({
    mutationFn: ({ habitId }) => claimHabitReward(habitId),
    onSuccess: (data, { habitId, deferDisplay }) => {
      const today = localTodayKey();
      const claimKey = `${today}:${habitId}`;
      setSessionClaimKeys((prev) =>
        prev.includes(claimKey)
          ? prev
          : [...prev.filter((item) => item.startsWith(`${today}:`)), claimKey],
      );

      if (deferDisplay && !reduced && data?.awarded > 0 && !data?.alreadyClaimed) {
        const prevBalance = Math.max(0, data.balance - data.awarded);
        clearHoldTimer();
        setHeldBalance(prevBalance);
        holdTimerRef.current = setTimeout(() => {
          setHeldBalance(null);
        }, 1600);
      }

      queryClient.setQueryData(['coins', userId], (prev) => {
        if (!prev) return prev;
        const existingTx = Array.isArray(prev.recentTransactions) ? prev.recentTransactions : [];
        const hasTodayTx = existingTx.some(
          (tx) =>
            tx.type === 'habit_reward' &&
            tx.habitId === habitId &&
            tx.rewardDate === today,
        );
        const nextTransactions =
          data?.awarded > 0 && !hasTodayTx
            ? [
                {
                  id: `optimistic-${today}-${habitId}`,
                  amount: data.awarded,
                  type: 'habit_reward',
                  habitId,
                  rewardDate: today,
                  shopItemId: null,
                  createdAt: new Date().toISOString(),
                },
                ...existingTx,
              ]
            : existingTx;
        return {
          ...prev,
          balance: data.balance,
          recentTransactions: nextTransactions,
        };
      });
      queryClient.invalidateQueries({ queryKey: ['coins'] });
      queryClient.invalidateQueries({ queryKey: ['shop'] });
    },
    onError: () => {
      releaseCoinHold();
    },
  });

  const balance = walletQuery.data?.balance ?? 0;
  const displayedTargetBalance = heldBalance !== null ? heldBalance : balance;
  const habitReward =
    typeof walletQuery.data?.habitReward === 'number' ? walletQuery.data.habitReward : null;
  const recentTransactions = useMemo(
    () => (Array.isArray(walletQuery.data?.recentTransactions) ? walletQuery.data.recentTransactions : []),
    [walletQuery.data?.recentTransactions],
  );
  const ready = !walletQuery.isLoading && !walletQuery.isError && Boolean(walletQuery.data);

  const canClaim = useCallback(
    (habitId) => {
      if (!habitId) return false;
      const today = localTodayKey();
      if (sessionClaimKeys.includes(`${today}:${habitId}`)) return false;
      return !recentTransactions.some(
        (tx) =>
          tx.type === 'habit_reward' &&
          tx.habitId === habitId &&
          tx.rewardDate === today,
      );
    },
    [recentTransactions, sessionClaimKeys],
  );

  const getTodayCoins = useCallback(() => {
    const wallet = queryClient.getQueryData(['coins', userId]);
    const list = Array.isArray(wallet?.recentTransactions) ? wallet.recentTransactions : [];
    const today = localTodayKey();
    return list.reduce(
      (sum, tx) =>
        (tx.type === 'habit_reward' || tx.type === 'perfect_day_bonus') && tx.rewardDate === today
          ? sum + (typeof tx.amount === 'number' ? tx.amount : 0)
          : sum,
      0,
    );
  }, [queryClient, userId]);

  const claimReward = useCallback(
    (habitId, options = {}) =>
      claimMutation.mutateAsync({ habitId, deferDisplay: Boolean(options?.deferDisplay) }),
    [claimMutation],
  );

  const measureOverlay = useCallback(() => {
    overlayRef.current?.measureInWindow?.((x, y) => {
      if (typeof x === 'number' && typeof y === 'number') {
        setOverlayOrigin({ x, y });
      }
    });
  }, []);

  const registerBadgeTarget = useCallback((measureFn) => {
    badgeMeasureRef.current = measureFn;
    return () => {
      if (badgeMeasureRef.current === measureFn) {
        badgeMeasureRef.current = null;
      }
    };
  }, []);

  const triggerCoinGain = useCallback(
    async ({ amount, sourceOrigin = null } = {}) => {
      if (reduced || !amount || amount <= 0) {
        releaseCoinHold();
        return;
      }

      const [measuredOverlay, measuredBadge] = await Promise.all([
        measureWithTimeout((done) => {
          if (!overlayRef.current?.measureInWindow) {
            done(null);
            return;
          }
          overlayRef.current.measureInWindow((x, y) => {
            done(typeof x === 'number' && typeof y === 'number' ? { x, y } : null);
          });
        }),
        measureWithTimeout(badgeMeasureRef.current),
      ]);

      if (measuredOverlay) {
        setOverlayOrigin(measuredOverlay);
      }

      flightCounterRef.current += 1;
      const id = `coin-flight-${flightCounterRef.current}`;
      setFlights((prev) => [
        ...prev,
        {
          id,
          amount,
          sourceOrigin,
          targetOrigin: measuredBadge,
        },
      ]);
    },
    [reduced, releaseCoinHold],
  );

  const handleFlightComplete = useCallback(
    (flightId) => {
      setFlights((prev) => prev.filter((item) => item.id !== flightId));
      releaseCoinHold();
    },
    [releaseCoinHold],
  );

  const value = useMemo(
    () => ({
      balance,
      displayedTargetBalance,
      habitReward,
      recentTransactions,
      ready,
      isLoading: walletQuery.isLoading,
      isError: walletQuery.isError,
      error: walletQuery.error,
      refetch: walletQuery.refetch,
      canClaim,
      claimReward,
      getTodayCoins,
      registerBadgeTarget,
      triggerCoinGain,
      releaseCoinHold,
    }),
    [
      balance,
      canClaim,
      claimReward,
      displayedTargetBalance,
      getTodayCoins,
      habitReward,
      ready,
      recentTransactions,
      registerBadgeTarget,
      releaseCoinHold,
      triggerCoinGain,
      walletQuery.error,
      walletQuery.isError,
      walletQuery.isLoading,
      walletQuery.refetch,
    ],
  );

  return (
    <CoinContext.Provider value={value}>
      {children}
      <CoinFlightOverlay
        flights={flights}
        overlayRef={overlayRef}
        overlayOrigin={overlayOrigin}
        onMeasureOverlay={measureOverlay}
        onComplete={handleFlightComplete}
      />
    </CoinContext.Provider>
  );
}

export function useCoins() {
  const value = useContext(CoinContext);
  if (!value) throw new Error('useCoins, CoinProvider içinde kullanılmalıdır.');
  return value;
}
