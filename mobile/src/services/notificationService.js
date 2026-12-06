import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import { formatReminderTime } from '../utils/timeUtils';

const CHANNEL_ID = 'habit-reminders';
const NOTIFICATION_KEY_PREFIX = 'habitpaw_notification_';
const storageKey = (habitId) => `${NOTIFICATION_KEY_PREFIX}${habitId}`;
const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
let handlerConfigured = false;

function getNotifications() {
  if (isExpoGo) return null;
  const Notifications = require('expo-notifications');
  if (!handlerConfigured) {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldPlaySound: true,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
    handlerConfigured = true;
  }
  return Notifications;
}

async function ensurePermission() {
  const Notifications = getNotifications();
  if (!Notifications) return false;
  if (Platform.OS === 'android') {
    try {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Alışkanlık hatırlatmaları',
        importance: Notifications.AndroidImportance.HIGH,
      });
    } catch (channelError) {
      // Expo Go Android scoped channel serializer can reject; do not block habit creation or show a technical error.
      if (__DEV__) {
        console.warn('Notification channel setup failed:', channelError);
      }
    }
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.status === 'granted') return true;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.status === 'granted';
}

export async function cancelHabitReminder(habitId) {
  const key = storageKey(habitId);
  const stored = await AsyncStorage.getItem(key).catch(() => null);
  const Notifications = getNotifications();
  if (stored) {
    if (Notifications) {
      let notificationIds;
      try {
        notificationIds = JSON.parse(stored);
      } catch {
        notificationIds = [stored];
      }
      if (Array.isArray(notificationIds)) {
        await Promise.all(
          notificationIds.map((id) =>
            Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined),
          ),
        );
      }
    }
    await AsyncStorage.removeItem(key).catch(() => undefined);
  }
}

export async function cancelAllHabitReminders() {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const notificationKeys = keys.filter((key) => key.startsWith(NOTIFICATION_KEY_PREFIX));
    if (notificationKeys.length > 0) {
      await AsyncStorage.multiRemove(notificationKeys);
    }
  } catch {
    // Ignore storage errors during sign-out cleanup.
  }

  const Notifications = getNotifications();
  if (!Notifications) return;
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
}

export async function syncHabitReminder(habit) {
  const Notifications = getNotifications();
  if (!Notifications) return false;
  if (!habit?.id) return false;
  await cancelHabitReminder(habit.id);
  const time = formatReminderTime(habit.reminderTime);
  if (!time || habit.isActive === false) return false;

  const permitted = await ensurePermission();
  if (!permitted) {
    throw new Error('Bildirim izni verilmedi. Telefon ayarlarından HabitPaw bildirimlerini açabilirsin.');
  }

  const [hour, minute] = time.split(':').map(Number);
  const content = {
    title: 'Paw seni bekliyor 🐾',
    body: `${habit.title} alışkanlığının zamanı geldi.`,
    data: { habitId: habit.id },
    sound: 'default',
  };
  const weekdays = habit.frequency === 'weekdays'
    ? [2, 3, 4, 5, 6]
    : habit.frequency === 'weekends'
      ? [1, 7]
      : null;
  const triggers = weekdays
    ? weekdays.map((weekday) => ({
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        weekday,
        hour,
        minute,
        channelId: CHANNEL_ID,
      }))
    : [{
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
        channelId: CHANNEL_ID,
      }];
  const notificationIds = await Promise.all(
    triggers.map((trigger) => Notifications.scheduleNotificationAsync({ content, trigger })),
  );
  await AsyncStorage.setItem(storageKey(habit.id), JSON.stringify(notificationIds));
  return true;
}

export async function syncAllHabitReminders(habits) {
  if (!Array.isArray(habits)) return;
  const activeIds = new Set(habits.map((habit) => String(habit.id)));

  try {
    const keys = await AsyncStorage.getAllKeys();
    const staleIds = keys
      .filter((key) => key.startsWith(NOTIFICATION_KEY_PREFIX))
      .map((key) => key.slice(NOTIFICATION_KEY_PREFIX.length))
      .filter((habitId) => !activeIds.has(habitId));
    await Promise.all(staleIds.map((habitId) => cancelHabitReminder(habitId)));
  } catch {
    // Ignore storage read errors when cleaning stale keys.
  }

  await Promise.all(
    habits.map((habit) => {
      const time = formatReminderTime(habit.reminderTime);
      if (habit.isActive === false || !time) {
        return cancelHabitReminder(habit.id).catch(() => false);
      }
      return syncHabitReminder(habit).catch(() => false);
    }),
  );
}
