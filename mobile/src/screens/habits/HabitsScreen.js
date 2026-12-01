import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import AppButton from '../../components/common/AppButton';
import AppBackground from '../../components/common/AppBackground';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingScreen from '../../components/common/LoadingScreen';
import HabitCard from '../../components/habits/HabitCard';
import { ROUTES } from '../../constants/routes';
import { useAppTheme } from '../../hooks/useAppTheme';
import { getHabits } from '../../services/habitService';
import { layout, spacing } from '../../theme/spacing';
import { createStyles } from './HabitsScreen.styles';

export default function HabitsScreen({ navigation }) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const tabOffset = Math.max(insets.bottom, 14);
  const scrollBottomPadding = Math.max(layout.tabBarHeight + tabOffset + spacing.lg, tabOffset + 166);
  const query = useQuery({ queryKey: ['habits'], queryFn: getHabits });

  if (query.isLoading) return <LoadingScreen message="Alışkanlıkların yükleniyor…" />;

  const habits = query.data ?? [];
  const activeHabits = habits.filter((habit) => habit.isActive !== false);
  const inactiveHabits = habits.filter((habit) => habit.isActive === false);

  return (
    <AppBackground>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView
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
              actionTitle="Alışkanlık ekle"
              onAction={() => navigation.navigate(ROUTES.ADD_HABIT)}
            />
          )}
          <AppButton title="Yeni alışkanlık" onPress={() => navigation.navigate(ROUTES.ADD_HABIT)} />
        </ScrollView>
      </SafeAreaView>
    </AppBackground>
  );
}
