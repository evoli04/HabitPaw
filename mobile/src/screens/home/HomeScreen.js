import { useCallback, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshControl, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import AppBackground from '../../components/common/AppBackground';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingScreen from '../../components/common/LoadingScreen';
import CatCharacter from '../../components/cat/CatCharacter';
import CatMoodMessage from '../../components/cat/CatMoodMessage';
import CelebrationPopup from '../../components/celebration/CelebrationPopup';
import DailyProgressCard from '../../components/habits/DailyProgressCard';
import HabitActionButton from '../../components/habits/HabitActionButton';
import HabitCard from '../../components/habits/HabitCard';
import { getTabOffset, getTabScrollBottomPadding } from '../../components/habits/tabLayout';
import { ROUTES } from '../../constants/routes';
import { useAuth } from '../../hooks/useAuth';
import { useAppDialog } from '../../contexts/DialogContext';
import { completeHabit, getHabits, getTodayHabits, uncompleteHabit } from '../../services/habitService';
import { getCatMood } from '../../utils/catMood';
import { useAppTheme } from '../../hooks/useAppTheme';
import { getProfile } from '../../services/profileService';
import { syncAllHabitReminders } from '../../services/notificationService';
import { getDisplayName } from '../../utils/displayName';
import { useCoins } from '../../contexts/CoinContext';
import { createStyles } from './HomeScreen.styles';

export default function HomeScreen({ navigation }) {
  const { user } = useAuth();
  const { colors } = useAppTheme();
  const { showDialog } = useAppDialog();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const compact = width < 360 || height < 700;
  const styles = useMemo(() => createStyles(colors, compact), [colors, compact]);
  const tabOffset = getTabOffset(insets.bottom);
  const scrollBottomPadding = getTabScrollBottomPadding();
  const queryClient = useQueryClient();
  const [activeId, setActiveId] = useState(null);
  const [celebration, setCelebration] = useState(null);
  const closeCelebration = useCallback(() => setCelebration(null), []);
  const [claimingReward, setClaimingReward] = useState(false);
  const { canClaim, claimReward, habitReward, refetch: refetchCoins } = useCoins();
  const todayQuery = useQuery({ queryKey: ['habits', 'today'], queryFn: getTodayHabits });
  const allHabitsQuery = useQuery({ queryKey: ['habits'], queryFn: getHabits });
  const profileQuery = useQuery({ queryKey: ['profile'], queryFn: getProfile });
  const mutation = useMutation({
    mutationFn: ({ id, completed }) => (completed ? uncompleteHabit(id) : completeHabit(id)),
    onSettled: () => setActiveId(null),
    onSuccess: async (_response, variables) => {
      if (!variables.completed && canClaim(variables.id)) {
        setCelebration({ id: variables.id, title: variables.title, result: null });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['habits', 'today'] }),
        queryClient.invalidateQueries({ queryKey: ['habits'] }),
        queryClient.invalidateQueries({ queryKey: ['progress'] }),
      ]);
    },
  });

  const habits = todayQuery.data ?? [];

  useEffect(() => {
    if (!allHabitsQuery.data) return;
    syncAllHabitReminders(allHabitsQuery.data).catch(() => undefined);
  }, [allHabitsQuery.data]);

  const completed = habits.filter((habit) => habit.completedToday).length;
  const mood = getCatMood(completed, habits.length);
  const displayName = getDisplayName(user, profileQuery.data);
  const date = new Intl.DateTimeFormat('tr-TR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  const toggle = (habit) => {
    setActiveId(habit.id);
    mutation.mutate({ id: habit.id, completed: habit.completedToday, title: habit.title });
  };

  const handleRefresh = useCallback(() => {
    todayQuery.refetch().catch(() => undefined);
    allHabitsQuery.refetch().catch(() => undefined);
    refetchCoins().catch(() => undefined);
  }, [allHabitsQuery, refetchCoins, todayQuery]);

  const collectReward = useCallback(async () => {
    if (!celebration || claimingReward) return;
    setClaimingReward(true);
    try {
      const result = await claimReward(celebration.id);
      setCelebration((current) => (current ? { ...current, result } : null));
    } catch (error) {
      closeCelebration();
      showDialog({
        title: 'Ödül alınamadı',
        message: error.message,
        tone: 'danger',
      });
    } finally {
      setClaimingReward(false);
    }
  }, [celebration, claimReward, claimingReward, closeCelebration, showDialog]);

  if (todayQuery.isLoading) return <LoadingScreen message="Bugünün alışkanlıkları hazırlanıyor…" />;

  return (
    <AppBackground>
      <CelebrationPopup
        visible={Boolean(celebration)}
        habitTitle={celebration?.title}
        rewardAmount={habitReward}
        claimedResult={celebration?.result ?? null}
        claiming={claimingReward}
        onClaim={collectReward}
        onClose={closeCelebration}
      />
      <SafeAreaView style={[styles.safeArea, { paddingBottom: tabOffset }]} edges={['top']}>
        <ScrollView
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
            <CatCharacter mood={mood} prominent />
            <CatMoodMessage mood={mood} />
          </View>
          <DailyProgressCard completed={completed} total={habits.length} />
          {mutation.error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {mutation.error.message}
            </Text>
          ) : null}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Bugünün alışkanlıkları</Text>
          </View>
          {todayQuery.isError ? (
            <ErrorState message={todayQuery.error.message} onRetry={todayQuery.refetch} />
          ) : habits.length === 0 ? (
            <EmptyState
              title="İlk alışkanlığını ekleyelim"
              message="Paw, seninle birlikte yeni bir rutin oluşturmaya hazır."
            />
          ) : (
            <View style={styles.list}>
              {habits.map((habit, index) => (
                <HabitCard
                  key={habit.id}
                  index={index}
                  habit={habit}
                  toggling={mutation.isPending && activeId === habit.id}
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
      </SafeAreaView>
    </AppBackground>
  );
}
