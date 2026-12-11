import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import AppBackground from '../../components/common/AppBackground';
import ErrorState from '../../components/common/ErrorState';
import LoadingScreen from '../../components/common/LoadingScreen';
import ScreenTopBar from '../../components/common/ScreenTopBar';
import CatCharacter from '../../components/cat/CatCharacter';
import CatMoodMessage from '../../components/cat/CatMoodMessage';
import DailyProgressCard from '../../components/habits/DailyProgressCard';
import HabitActionButton from '../../components/habits/HabitActionButton';
import FirstHabitPicker from '../../components/habits/FirstHabitPicker';
import HabitCard from '../../components/habits/HabitCard';
import { PENDING_FIRST_HABIT_KEY } from '../../constants/habits';
import { ROUTES } from '../../constants/routes';
import { useAuth } from '../../hooks/useAuth';
import { useCelebration } from '../../contexts/CelebrationContext';
import { completeHabit, createHabit, getHabits, getTodayHabits, uncompleteHabit } from '../../services/habitService';
import { feedback } from '../../services/feedback';
import { getCatMood } from '../../utils/catMood';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useTabScrollPadding } from '../../hooks/useTabScrollPadding';
import { getProfile } from '../../services/profileService';
import { syncAllHabitReminders } from '../../services/notificationService';
import { getDisplayName } from '../../utils/displayName';
import { useCoins } from '../../contexts/CoinContext';
import { useGamification } from '../../contexts/GamificationContext';
import { createStyles } from './HomeScreen.styles';

export default function HomeScreen({ navigation }) {
  const { user } = useAuth();
  const { colors } = useAppTheme();
  const { width, height } = useWindowDimensions();
  const compact = width < 360 || height < 700;
  const styles = useMemo(() => createStyles(colors, compact), [colors, compact]);
  const { scrollBottomPadding } = useTabScrollPadding({ hasAiButton: true });
  const queryClient = useQueryClient();
  const [activeId, setActiveId] = useState(null);
  const [claimError, setClaimError] = useState(null);
  const [retryingClaim, setRetryingClaim] = useState(false);
  const checkOriginsRef = useRef({});
  const hasMountedListRef = useRef(false);
  const {
    canClaim,
    claimReward,
    getTodayCoins,
    refetch: refetchCoins,
    releaseCoinHold,
    triggerCoinGain,
  } = useCoins();
  const { celebrate } = useCelebration();
  const { applyCompleteResult, releaseDeferredBadges, invalidateGamification } = useGamification();
  const todayQuery = useQuery({ queryKey: ['habits', 'today'], queryFn: getTodayHabits });
  const allHabitsQuery = useQuery({ queryKey: ['habits'], queryFn: getHabits });
  const profileQuery = useQuery({ queryKey: ['profile'], queryFn: getProfile });
  const mutation = useMutation({
    mutationFn: ({ id, completed }) => (completed ? uncompleteHabit(id) : completeHabit(id)),
    onSettled: () => setActiveId(null),
    onSuccess: async (response, variables) => {
      if (variables.completed) {
        feedback.habitUncompleted();
        setClaimError((current) => (current?.habitId === variables.id ? null : current));
        invalidateGamification();
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['habits', 'today'] }),
          queryClient.invalidateQueries({ queryKey: ['habits'] }),
          queryClient.invalidateQueries({ queryKey: ['progress'] }),
        ]);
        return;
      }

      const completedAt = Date.now();
      const gamification = response?.gamification ?? null;
      const milestone = typeof gamification?.milestone === 'number' ? gamification.milestone : null;
      const bonusCoins =
        gamification?.perfectDay?.bonusAwarded && typeof gamification.perfectDay.bonus === 'number'
          ? gamification.perfectDay.bonus
          : 0;
      feedback.habitCompleted();
      if (gamification) {
        // A milestone popup replaces the badge toast for its own streak badge.
        applyCompleteResult(gamification, {
          handledBadgeIds: milestone ? [`streak_${milestone}`] : [],
          deferBadges: true,
        });
        if (gamification.streak?.extendedToday && !milestone) {
          feedback.streakExtended();
        }
      }
      setClaimError((current) => (current?.habitId === variables.id ? null : current));

      const shouldClaim = canClaim(variables.id);
      let claimResult = null;
      let claimFailed = false;

      const claimPromise = shouldClaim
        ? claimReward(variables.id, { deferDisplay: true })
            .then((result) => {
              claimResult = result;
            })
            .catch((error) => {
              claimFailed = true;
              setClaimError({
                habitId: variables.id,
                message: error?.message || 'Coin ödülü alınamadı.',
              });
            })
        : Promise.resolve();

      await Promise.all([
        claimPromise,
        queryClient.invalidateQueries({ queryKey: ['habits', 'today'] }),
        queryClient.invalidateQueries({ queryKey: ['habits'] }),
        queryClient.invalidateQueries({ queryKey: ['progress'] }),
      ]);

      const updatedToday = queryClient.getQueryData(['habits', 'today']);
      const listToCheck = Array.isArray(updatedToday) ? updatedToday : [];
      const reachedFullDay =
        listToCheck.length > 0 && listToCheck.every((habit) => habit.completedToday);

      let didCelebrate = false;
      if (milestone || reachedFullDay) {
        // The ledger must contain the perfect-day bonus before today's coin total is read.
        await queryClient.refetchQueries({ queryKey: ['coins'] }).catch(() => undefined);
      }
      if (milestone) {
        didCelebrate = await celebrate({
          type: 'streak-milestone',
          days: milestone,
          message: reachedFullDay
            ? `Paw seninle gurur duyuyor! ${milestone} gün üst üste ve bugünün tüm alışkanlıkları tamam.`
            : `${milestone} gün üst üste! Paw patilerini çırpıyor, böyle devam et.`,
          todayCoins: reachedFullDay ? getTodayCoins() : null,
          alsoDayComplete: reachedFullDay,
        });
      }
      if (!didCelebrate && reachedFullDay) {
        didCelebrate = await celebrate({
          type: 'day-complete',
          todayCoins: getTodayCoins(),
        });
      }

      // Toasts wait for the popup (if any) to close; the queue is paused while a celebration is open.
      if (gamification) {
        releaseDeferredBadges(
          (gamification.newBadges ?? []).filter((badge) => badge.id !== `streak_${milestone}`),
        );
      }

      if (!didCelebrate && !claimFailed && claimResult?.awarded > 0 && !claimResult?.alreadyClaimed) {
        const remainingDelay = Math.max(0, 200 - (Date.now() - completedAt));
        feedback.coinsEarned(remainingDelay);
        triggerCoinGain({
          amount: claimResult.awarded + bonusCoins,
          sourceOrigin: checkOriginsRef.current[variables.id] ?? null,
        });
      } else {
        releaseCoinHold();
      }
    },
  });

  const firstHabitMutation = useMutation({
    mutationFn: (title) => createHabit({ title, frequency: 'daily' }),
    onSuccess: async () => {
      invalidateGamification();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['habits', 'today'] }),
        queryClient.invalidateQueries({ queryKey: ['habits'] }),
        queryClient.invalidateQueries({ queryKey: ['progress'] }),
      ]);
    },
  });
  const pendingCheckedRef = useRef(false);

  // Habit chosen in onboarding before sign-in: create it once, then forget it.
  useEffect(() => {
    if (pendingCheckedRef.current) return;
    if (!allHabitsQuery.isFetchedAfterMount || allHabitsQuery.isFetching || !Array.isArray(allHabitsQuery.data)) return;
    pendingCheckedRef.current = true;
    const hasHabits = allHabitsQuery.data.length > 0;
    (async () => {
      const raw = await AsyncStorage.getItem(PENDING_FIRST_HABIT_KEY).catch(() => null);
      if (!raw) return;
      let pending = null;
      try {
        pending = JSON.parse(raw);
      } catch {
        pending = null;
      }
      const title = typeof pending?.title === 'string' ? pending.title.trim().slice(0, 100) : '';
      if (hasHabits || !title) {
        await AsyncStorage.removeItem(PENDING_FIRST_HABIT_KEY).catch(() => undefined);
        return;
      }
      try {
        await firstHabitMutation.mutateAsync(title);
        await AsyncStorage.removeItem(PENDING_FIRST_HABIT_KEY).catch(() => undefined);
      } catch {
        // Keep the record; the picker below still lets the user add a habit.
        pendingCheckedRef.current = false;
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allHabitsQuery.data, allHabitsQuery.isFetchedAfterMount, allHabitsQuery.isFetching]);

  const habits = todayQuery.data ?? [];
  const initialStagger = !hasMountedListRef.current;

  useEffect(() => {
    if (habits.length > 0) {
      hasMountedListRef.current = true;
    }
  }, [habits.length]);

  useEffect(() => {
    if (!allHabitsQuery.data) return;
    syncAllHabitReminders(allHabitsQuery.data).catch(() => undefined);
  }, [allHabitsQuery.data]);

  const completed = habits.filter((habit) => habit.completedToday).length;
  const mood = getCatMood(completed, habits.length);

  // Each time the completed count goes up the cat plays its one-shot cheer. The first data load only records the
  // baseline, so opening the app with habits already done does not cheer.
  const [reactionKey, setReactionKey] = useState(0);
  const previousCompletedRef = useRef(null);
  const hasTodayData = Boolean(todayQuery.data);
  useEffect(() => {
    if (!hasTodayData) return;
    const previous = previousCompletedRef.current;
    previousCompletedRef.current = completed;
    if (previous !== null && completed > previous) setReactionKey((key) => key + 1);
  }, [completed, hasTodayData]);
  const displayName = getDisplayName(user, profileQuery.data);
  const date = new Intl.DateTimeFormat('tr-TR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  const handleCheckOrigin = useCallback((habitId, origin) => {
    checkOriginsRef.current[habitId] = origin;
  }, []);

  const toggle = (habit) => {
    setActiveId(habit.id);
    mutation.mutate({ id: habit.id, completed: habit.completedToday, title: habit.title });
  };

  const handleRefresh = useCallback(() => {
    todayQuery.refetch().catch(() => undefined);
    allHabitsQuery.refetch().catch(() => undefined);
    refetchCoins().catch(() => undefined);
  }, [allHabitsQuery, refetchCoins, todayQuery]);

  const retryClaim = useCallback(async () => {
    if (!claimError || retryingClaim) return;
    setRetryingClaim(true);
    try {
      const result = await claimReward(claimError.habitId, { deferDisplay: true });
      setClaimError(null);
      if (result?.awarded > 0 && !result?.alreadyClaimed) {
        feedback.coinsEarned(0);
        triggerCoinGain({
          amount: result.awarded,
          sourceOrigin: checkOriginsRef.current[claimError.habitId] ?? null,
        });
      } else {
        releaseCoinHold();
      }
    } catch (error) {
      setClaimError((current) =>
        current ? { ...current, message: error?.message || 'Coin ödülü alınamadı.' } : null,
      );
    } finally {
      setRetryingClaim(false);
    }
  }, [claimError, claimReward, retryingClaim]);

  if (todayQuery.isLoading) return <LoadingScreen message="Bugünün alışkanlıkları hazırlanıyor…" />;

  return (
    <AppBackground>
      <ScreenTopBar />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: scrollBottomPadding }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={todayQuery.isRefetching}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
          />
        }
      >
        <View style={styles.header}>
          <Text style={styles.greeting}>Merhaba {displayName} 👋</Text>
          <Text style={styles.date}>{date}</Text>
        </View>
        <View style={styles.catArea}>
          <CatCharacter mood={mood} prominent reactionKey={reactionKey} />
          <CatMoodMessage mood={mood} />
        </View>
        <DailyProgressCard completed={completed} total={habits.length} />
        {mutation.error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {mutation.error.message}
          </Text>
        ) : null}
        {claimError ? (
          <View accessibilityRole="alert" style={styles.claimErrorBanner}>
            <Text style={styles.claimErrorText}>{claimError.message}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Coin ödülünü tekrar dene"
              disabled={retryingClaim}
              onPress={retryClaim}
              style={({ pressed }) => [styles.retryButton, pressed && styles.retryButtonPressed]}
            >
              {retryingClaim ? (
                <ActivityIndicator size="small" color={colors.onPrimary} />
              ) : (
                <Text maxFontSizeMultiplier={1.35} style={styles.retryButtonText}>
                  Tekrar dene
                </Text>
              )}
            </Pressable>
          </View>
        ) : null}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Bugünün alışkanlıkları</Text>
        </View>
        {todayQuery.isError ? (
          <ErrorState message={todayQuery.error.message} onRetry={todayQuery.refetch} />
        ) : habits.length === 0 ? (
          <FirstHabitPicker
            title="İlk alışkanlığını ekleyelim"
            message="Paw seninle yeni bir rutin kurmaya hazır. Birine dokun, hemen eklensin."
            disabled={firstHabitMutation.isPending}
            onSelect={(title) => {
              AsyncStorage.removeItem(PENDING_FIRST_HABIT_KEY).catch(() => undefined);
              firstHabitMutation.mutate(title);
            }}
          />
        ) : (
          <View style={styles.list}>
            {habits.map((habit, index) => (
              <HabitCard
                key={habit.id}
                index={index}
                initialStagger={initialStagger}
                habit={habit}
                toggling={mutation.isPending && activeId === habit.id}
                onCheckOrigin={handleCheckOrigin}
                onToggle={() => toggle(habit)}
              />
            ))}
          </View>
        )}
        <HabitActionButton
          title="Yeni alışkanlık ekle"
          icon="add"
          onPress={() => navigation.navigate(ROUTES.ADD_HABIT)}
        />
      </ScrollView>
    </AppBackground>
  );
}
