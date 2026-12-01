import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import AppBackground from '../../components/common/AppBackground';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingScreen from '../../components/common/LoadingScreen';
import ProgressBarChart from '../../components/progress/ProgressBarChart';
import { getTabOffset, getTabScrollBottomPadding } from '../../components/habits/tabLayout';
import { getFrequencyLabel } from '../../constants/habits';
import { ROUTES } from '../../constants/routes';
import { useAppTheme } from '../../hooks/useAppTheme';
import { getProgress } from '../../services/progressService';
import { createStyles } from './ProgressScreen.styles';

const RANGE_OPTIONS = [
  { value: 'week', label: 'Hafta' },
  { value: 'month', label: 'Ay' },
];

function formatBestDay(dateString) {
  if (!dateString) return null;
  const [year, month, day] = dateString.split('-').map(Number);
  if (!year || !month || !day) return dateString;
  return new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export default function ProgressScreen({ navigation }) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const tabOffset = getTabOffset(insets.bottom);
  const scrollBottomPadding = getTabScrollBottomPadding();
  const [range, setRange] = useState('week');

  const query = useQuery({
    queryKey: ['progress', range],
    queryFn: () => getProgress(range),
  });

  if (query.isLoading && !query.data) {
    return <LoadingScreen message="İlerlemen hesaplanıyor…" />;
  }

  const data = query.data;
  const summary = data?.summary;
  const points = data?.points ?? [];
  const habits = data?.habits ?? [];
  const isEmpty =
    Boolean(summary) &&
    summary.activeHabits === 0 &&
    habits.length === 0 &&
    summary.completed === 0;
  const bestDayLabel = formatBestDay(summary?.bestDay);

  return (
    <AppBackground>
      <SafeAreaView style={[styles.safeArea, { paddingBottom: tabOffset }]} edges={['top']}>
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
            <Text style={styles.title}>İlerleme</Text>
            <Text style={styles.subtitle}>Alışkanlık istatistiklerin ve serilerin.</Text>
          </View>

          <View accessibilityRole="tablist" style={styles.rangeSwitch}>
            {RANGE_OPTIONS.map((option) => {
              const selected = range === option.value;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${option.label} görünümü`}
                  onPress={() => setRange(option.value)}
                  style={[styles.rangeTab, selected && styles.rangeTabSelected]}
                >
                  <Text style={[styles.rangeTabText, selected && styles.rangeTabTextSelected]}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {query.isLoading ? (
            <View style={styles.inlineLoading}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.inlineLoadingText}>Veriler güncelleniyor…</Text>
            </View>
          ) : query.isError ? (
            <ErrorState message={query.error.message} onRetry={query.refetch} />
          ) : isEmpty ? (
            <EmptyState
              title="Henüz ilerleme verisi yok"
              message="Aktif alışkanlık eklediğinde günlük grafiklerin, serilerin ve özetin burada görünecek."
              actionTitle="Alışkanlık ekle"
              onAction={() => navigation.navigate(ROUTES.ADD_HABIT)}
            />
          ) : (
            <>
              <View style={styles.summaryCard}>
                <View style={styles.summaryRow}>
                  <View style={styles.summaryCopy}>
                    <Text style={styles.summaryLabel}>
                      {range === 'month' ? 'Aylık tamamlanma oranı' : 'Haftalık tamamlanma oranı'}
                    </Text>
                    <Text style={styles.summaryCount}>
                      {summary.completed} / {summary.scheduled} alışkanlık tamamlandı
                    </Text>
                  </View>
                  <Text style={styles.summaryPercent}>%{summary.percent}</Text>
                </View>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${Math.min(summary.percent, 100)}%` }]} />
                </View>
                <View style={styles.summaryMetaRow}>
                  <Text style={styles.summaryMeta}>Mükemmel gün: {summary.perfectDays}</Text>
                  <Text style={styles.summaryMeta}>Aktif alışkanlık: {summary.activeHabits}</Text>
                </View>
                {bestDayLabel ? (
                  <Text style={styles.bestDay}>En verimli gün: {bestDayLabel}</Text>
                ) : null}
              </View>

              <View style={styles.streakRow}>
                <View style={styles.streakCard}>
                  <View style={[styles.streakIcon, { backgroundColor: colors.primaryLight }]}>
                    <Ionicons name="flame-outline" size={22} color={colors.primary} />
                  </View>
                  <Text style={styles.streakValue}>{summary.currentStreak} gün</Text>
                  <Text style={styles.streakLabel}>Mevcut seri</Text>
                </View>
                <View style={styles.streakCard}>
                  <View style={[styles.streakIcon, { backgroundColor: colors.primaryLight }]}>
                    <Ionicons name="trophy-outline" size={22} color={colors.accent} />
                  </View>
                  <Text style={styles.streakValue}>{summary.longestStreak} gün</Text>
                  <Text style={styles.streakLabel}>En uzun seri</Text>
                </View>
              </View>

              <ProgressBarChart points={points} range={range} />

              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Alışkanlık özeti</Text>
                {habits.length === 0 ? (
                  <View style={styles.emptySectionCard}>
                    <Text style={styles.emptySectionText}>
                      Bu aralıkta izlenecek aktif alışkanlık bulunmuyor.
                    </Text>
                  </View>
                ) : (
                  <View style={styles.habitList}>
                    {habits.map((habit) => (
                      <View key={habit.habitId} style={styles.habitRowCard}>
                        <View style={styles.habitRowTop}>
                          <View style={styles.habitCopy}>
                            <Text style={styles.habitTitle} numberOfLines={1}>
                              {habit.title}
                            </Text>
                            <Text style={styles.habitMeta}>
                              {getFrequencyLabel(habit.frequency)} · {habit.completed}/{habit.scheduled}
                            </Text>
                          </View>
                          <Text style={styles.habitPercent}>%{habit.percent}</Text>
                        </View>
                        <View style={styles.habitTrack}>
                          <View
                            style={[
                              styles.habitFill,
                              {
                                width: `${Math.min(habit.percent, 100)}%`,
                                backgroundColor:
                                  habit.percent === 100 && habit.scheduled > 0
                                    ? colors.success
                                    : colors.primary,
                              },
                            ]}
                          />
                        </View>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </AppBackground>
  );
}
