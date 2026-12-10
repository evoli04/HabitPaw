import { useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import AppBackground from '../../components/common/AppBackground';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingScreen from '../../components/common/LoadingScreen';
import ScreenTopBar from '../../components/common/ScreenTopBar';
import HabitActionButton from '../../components/habits/HabitActionButton';
import HabitCard from '../../components/habits/HabitCard';
import { ROUTES } from '../../constants/routes';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useTabScrollPadding } from '../../hooks/useTabScrollPadding';
import { getHabits } from '../../services/habitService';
import { createStyles } from './HabitsScreen.styles';

export default function HabitsScreen({ navigation }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { scrollBottomPadding } = useTabScrollPadding({ hasAiButton: true });
  const query = useQuery({ queryKey: ['habits'], queryFn: getHabits });
  const hasMountedListRef = useRef(false);
  const habits = query.data ?? [];
  const initialStagger = !hasMountedListRef.current;

  useEffect(() => {
    if (habits.length > 0) {
      hasMountedListRef.current = true;
    }
  }, [habits.length]);

  if (query.isLoading) return <LoadingScreen message="Alışkanlıkların yükleniyor…" />;

  const activeHabits = habits.filter((habit) => habit.isActive !== false);
  const inactiveHabits = habits.filter((habit) => habit.isActive === false);

  return (
    <AppBackground>
      <ScreenTopBar />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: scrollBottomPadding }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching}
            onRefresh={query.refetch}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
          />
        }
      >
        <View style={styles.header}>
          <View style={styles.headerCopy}>
            <Text style={styles.title}>Alışkanlıklarım</Text>
            <Text style={styles.subtitle}>Küçük adımlarının tamamı burada.</Text>
          </View>
        </View>
        {query.isError ? (
          <ErrorState message={query.error.message} onRetry={query.refetch} />
        ) : habits.length ? (
          <View style={styles.sections}>
            {activeHabits.length ? (
              <View style={styles.section}>
                {inactiveHabits.length ? (
                  <Text style={styles.sectionTitle}>Aktif alışkanlıklar</Text>
                ) : null}
                <View style={styles.list}>
                  {activeHabits.map((habit, index) => (
                    <HabitCard
                      key={habit.id}
                      index={index}
                      initialStagger={initialStagger}
                      habit={habit}
                      onPress={() => navigation.navigate(ROUTES.HABIT_DETAIL, { id: habit.id })}
                    />
                  ))}
                </View>
              </View>
            ) : null}
            {inactiveHabits.length ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitleMuted}>Duraklatılanlar</Text>
                <View style={styles.list}>
                  {inactiveHabits.map((habit, index) => (
                    <HabitCard
                      key={habit.id}
                      index={index}
                      initialStagger={initialStagger}
                      habit={habit}
                      onPress={() => navigation.navigate(ROUTES.HABIT_DETAIL, { id: habit.id })}
                    />
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        ) : (
          <EmptyState
            title="İlk alışkanlığını ekleyelim"
            message="Paw, yeni rutinin için seni bekliyor."
          />
        )}
        <HabitActionButton
          title="Yeni alışkanlık"
          onPress={() => navigation.navigate(ROUTES.ADD_HABIT)}
        />
      </ScrollView>
    </AppBackground>
  );
}
