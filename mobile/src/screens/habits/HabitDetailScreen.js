import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppBackground from '../../components/common/AppBackground';
import ErrorState from '../../components/common/ErrorState';
import LoadingScreen from '../../components/common/LoadingScreen';
import HabitActionButton from '../../components/habits/HabitActionButton';
import { getFrequencyLabel } from '../../constants/habits';
import { ROUTES } from '../../constants/routes';
import { useAppDialog } from '../../contexts/DialogContext';
import { useAppTheme } from '../../hooks/useAppTheme';
import { deleteHabit, getHabitById, getHabitStreak, updateHabit } from '../../services/habitService';
import { cancelHabitReminder, syncHabitReminder } from '../../services/notificationService';
import { formatReminderTime } from '../../utils/timeUtils';
import { createStyles } from './HabitDetailScreen.styles';

function formatIsoDate(dateString) {
  if (!dateString) return null;
  const [year, month, day] = dateString.split('-').map(Number);
  if (!year || !month || !day) return dateString;
  return new Intl.DateTimeFormat('tr-TR', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export default function HabitDetailScreen({ route, navigation }) {
  const { id } = route.params;
  const { showDialog } = useAppDialog();
  const { colors, isDark } = useAppTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const queryClient = useQueryClient();

  const query = useQuery({ queryKey: ['habits', id], queryFn: () => getHabitById(id) });
  const streakQuery = useQuery({
    queryKey: ['habits', id, 'streak'],
    queryFn: () => getHabitStreak(id),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (nextIsActive) => updateHabit(id, { isActive: nextIsActive }),
    onSuccess: async (updatedHabit) => {
      queryClient.setQueryData(['habits', id], updatedHabit);
      try {
        await syncHabitReminder(updatedHabit);
      } catch (reminderError) {
        showDialog({
          title: 'Hatırlatma güncellenemedi',
          message: reminderError.message,
        });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['habits'] }),
        queryClient.invalidateQueries({ queryKey: ['habits', 'today'] }),
        queryClient.invalidateQueries({ queryKey: ['progress'] }),
      ]);
    },
    onError: (error) => {
      showDialog({ title: 'Güncellenemedi', message: error.message, tone: 'danger' });
    },
  });

  const removeMutation = useMutation({
    mutationFn: () => deleteHabit(id),
    onSuccess: async () => {
      await cancelHabitReminder(id).catch(() => undefined);
      queryClient.removeQueries({ queryKey: ['habits', id] });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['habits'] }),
        queryClient.invalidateQueries({ queryKey: ['habits', 'today'] }),
        queryClient.invalidateQueries({ queryKey: ['progress'] }),
      ]);
      navigation.goBack();
    },
    onError: (error) => showDialog({ title: 'Silinemedi', message: error.message, tone: 'danger' }),
  });

  const confirmDelete = () => {
    showDialog({
      title: 'Alışkanlığı sil',
      message: 'Bu alışkanlık ve tamamlama kayıtları kalıcı olarak silinecek. Emin misin?',
      tone: 'danger',
      actions: [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Sil', style: 'destructive', onPress: () => removeMutation.mutate() },
      ],
    });
  };

  if (query.isLoading) return <LoadingScreen message="Alışkanlık yükleniyor…" />;
  if (query.isError) {
    return (
      <AppBackground>
        <SafeAreaView style={styles.safeArea}>
          <ErrorState message={query.error.message} onRetry={query.refetch} />
        </SafeAreaView>
      </AppBackground>
    );
  }

  const habit = query.data;
  const isPaused = habit.isActive === false;
  const reminder = formatReminderTime(habit.reminderTime);
  const streak = streakQuery.data;
  const lastCompletedLabel = formatIsoDate(streak?.lastCompletedOn);

  return (
    <AppBackground>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.hero}>
            <Text style={styles.paw}>🐾</Text>
            <Text style={styles.title}>{habit.title}</Text>
            <Text
              maxFontSizeMultiplier={1.35}
              style={[styles.status, isPaused ? styles.statusInactive : styles.statusActive]}
            >
              {isPaused ? 'Pasif' : 'Aktif'}
            </Text>
          </View>

          <View style={styles.streakCard}>
            <Text style={styles.sectionHeading}>Seri durumu</Text>
            {streakQuery.isLoading ? (
              <View style={styles.streakState}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.streakHint}>Seri hesaplanıyor…</Text>
              </View>
            ) : streakQuery.isError ? (
              <Text style={styles.streakError}>Seri bilgisi şu an alınamadı.</Text>
            ) : (
              <>
                <View style={styles.streakRow}>
                  <View style={styles.streakBox}>
                    <Ionicons name="flame-outline" size={20} color={colors.primary} />
                    <Text style={styles.streakValue}>{streak?.currentStreak ?? 0} gün</Text>
                    <Text style={styles.streakLabel}>Mevcut seri</Text>
                  </View>
                  <View style={styles.streakBox}>
                    <Ionicons name="trophy-outline" size={20} color={colors.accentText} />
                    <Text style={styles.streakValue}>{streak?.longestStreak ?? 0} gün</Text>
                    <Text style={styles.streakLabel}>En uzun seri</Text>
                  </View>
                </View>
                {lastCompletedLabel ? (
                  <Text style={styles.lastCompleted}>Son tamamlama: {lastCompletedLabel}</Text>
                ) : null}
              </>
            )}
          </View>

          <View style={styles.card}>
            <DetailRow label="Açıklama" value={habit.description || 'Açıklama eklenmemiş'} styles={styles} />
            <DetailRow label="Sıklık" value={getFrequencyLabel(habit.frequency)} styles={styles} />
            <DetailRow label="Hatırlatma" value={reminder || 'Ayarlanmamış'} styles={styles} />
            <DetailRow
              label="Oluşturulma"
              value={new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long' }).format(new Date(habit.createdAt))}
              styles={styles}
            />
          </View>

          <View style={styles.actions}>
            <HabitActionButton
              title="Düzenle"
              onPress={() => navigation.navigate(ROUTES.EDIT_HABIT, { id })}
            />
            <HabitActionButton
              title={isPaused ? 'Devam ettir' : 'Duraklat'}
              variant="outline"
              loading={toggleActiveMutation.isPending}
              onPress={() => toggleActiveMutation.mutate(isPaused)}
            />
            <HabitActionButton
              title="Alışkanlığı sil"
              variant="outline"
              loading={removeMutation.isPending}
              onPress={confirmDelete}
            />
          </View>
        </ScrollView>
      </SafeAreaView>
    </AppBackground>
  );
}

function DetailRow({ label, value, styles }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}
