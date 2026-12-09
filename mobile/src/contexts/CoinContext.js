import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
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

export function CoinProvider({ children, userId }) {
  const queryClient = useQueryClient();
  const [sessionClaimKeys, setSessionClaimKeys] = useState([]);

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
    mutationFn: (habitId) => claimHabitReward(habitId),
    onSuccess: (data, habitId) => {
      const today = localTodayKey();
      const claimKey = `${today}:${habitId}`;
      setSessionClaimKeys((prev) =>
        prev.includes(claimKey)
          ? prev
          : [...prev.filter((item) => item.startsWith(`${today}:`)), claimKey],
      );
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
  });

  const balance = walletQuery.data?.balance ?? 0;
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
        tx.type === 'habit_reward' && tx.rewardDate === today
          ? sum + (typeof tx.amount === 'number' ? tx.amount : 0)
          : sum,
      0,
    );
  }, [queryClient, userId]);

  const claimReward = useCallback(
    (habitId) => claimMutation.mutateAsync(habitId),
    [claimMutation],
  );

  const value = useMemo(
    () => ({
      balance,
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
    }),
    [
      balance,
      canClaim,
      claimReward,
      getTodayCoins,
      habitReward,
      ready,
      recentTransactions,
      walletQuery.error,
      walletQuery.isError,
      walletQuery.isLoading,
      walletQuery.refetch,
    ],
  );

  return <CoinContext.Provider value={value}>{children}</CoinContext.Provider>;
}

export function useCoins() {
  const value = useContext(CoinContext);
  if (!value) throw new Error('useCoins, CoinProvider içinde kullanılmalıdır.');
  return value;
}
