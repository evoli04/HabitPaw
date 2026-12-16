import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import {
  MAX_REMINDER_TRIGGERS,
  canRotate,
  planAllReminders,
  planHabit,
  planStreakRisk,
} from '../utils/reminderPlan';
import { createSerialQueue } from '../utils/serialQueue';
import { formatReminderTime } from '../utils/timeUtils';

const CHANNEL_ID = 'habit-reminders';
const NOTIFICATION_KEY_PREFIX = 'habitpaw_notification_';
const storageKey = (habitId) => `${NOTIFICATION_KEY_PREFIX}${habitId}`;
const STREAK_RISK_ID = 'habitpaw-streak-risk';
export const STREAK_REMINDER_PREF_KEY = 'habitpaw_streak_reminder_enabled';
const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
let handlerConfigured = false;
// Every change to habit reminders goes through this queue. Overlapping runs (save screen + home refresh)
// would otherwise both schedule, and only the last stored ids could ever be cancelled.
const enqueue = createSerialQueue();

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

export function cancelHabitReminder(habitId) {
  return enqueue(() => cancelStoredReminder(habitId));
}

async function cancelStoredReminder(habitId) {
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

export function cancelAllHabitReminders() {
  return enqueue(cancelEverything);
}

async function cancelEverything() {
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

async function scheduleTriggers(Notifications, triggers) {
  return Promise.all(
    triggers.map((item) =>
      Notifications.scheduleNotificationAsync({
        content: {
          title: item.title,
          body: item.body,
          data: { habitId: item.habitId },
          sound: 'default',
        },
        trigger: item.weekday == null
          ? {
              type: Notifications.SchedulableTriggerInputTypes.DAILY,
              hour: item.hour,
              minute: item.minute,
              channelId: CHANNEL_ID,
            }
          : {
              type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
              weekday: item.weekday,
              hour: item.hour,
              minute: item.minute,
              channelId: CHANNEL_ID,
            },
      }),
    ),
  );
}

/** Triggers currently stored for every habit except `exceptId`. */
async function countStoredTriggers(exceptId) {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter(
      (key) => key.startsWith(NOTIFICATION_KEY_PREFIX) && key !== storageKey(exceptId),
    );
    const entries = await AsyncStorage.multiGet(keys);
    return entries.reduce((sum, [, value]) => {
      try {
        const parsed = JSON.parse(value);
        return sum + (Array.isArray(parsed) ? parsed.length : 1);
      } catch {
        return sum + 1;
      }
    }, 0);
  } catch {
    return 0;
  }
}

async function scheduleHabit(Notifications, habit, time, rotate) {
  const triggers = planHabit(habit, time, rotate);
  if (triggers.length === 0) return false;
  const ids = await scheduleTriggers(Notifications, triggers);
  await AsyncStorage.setItem(storageKey(habit.id), JSON.stringify(ids));
  return true;
}

export function syncHabitReminder(habit) {
  return enqueue(() => syncOne(habit));
}

async function syncOne(habit) {
  const Notifications = getNotifications();
  if (!Notifications) return false;
  if (!habit?.id) return false;
  await cancelStoredReminder(habit.id);
  const time = formatReminderTime(habit.reminderTime);
  if (!time || habit.isActive === false) return false;

  const permitted = await ensurePermission();
  if (!permitted) {
    throw new Error('Bildirim izni verilmedi. Telefon ayarlarından HabitPaw bildirimlerini açabilirsin.');
  }
  const used = await countStoredTriggers(habit.id);
  return scheduleHabit(Notifications, habit, time, canRotate(habit, used, MAX_REMINDER_TRIGGERS));
}

/** Cancels habit notifications the stored ids no longer know about. */
async function cancelUntrackedReminders(Notifications) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  await Promise.all(
    scheduled
      .filter((request) => request.content?.data?.habitId != null)
      .map((request) =>
        Notifications.cancelScheduledNotificationAsync(request.identifier).catch(() => undefined),
      ),
  );
}

export function syncAllHabitReminders(habits) {
  return enqueue(() => syncEvery(habits));
}

async function syncEvery(habits) {
  if (!Array.isArray(habits)) return;
  const Notifications = getNotifications();
  if (!Notifications) return;
  const activeIds = new Set(habits.map((habit) => String(habit.id)));

  try {
    const keys = await AsyncStorage.getAllKeys();
    const staleIds = keys
      .filter((key) => key.startsWith(NOTIFICATION_KEY_PREFIX))
      .map((key) => key.slice(NOTIFICATION_KEY_PREFIX.length))
      .filter((habitId) => !activeIds.has(habitId));
    await Promise.all(staleIds.map((habitId) => cancelStoredReminder(habitId)));
  } catch {
    // Ignore storage read errors when cleaning stale keys.
  }

  // Reschedule from scratch so the whole set follows one plan (rotation vs fallback).
  await Promise.all(habits.map((habit) => cancelStoredReminder(habit.id).catch(() => undefined)));
  await cancelUntrackedReminders(Notifications);
  const plan = planAllReminders(habits, formatReminderTime);
  if (plan.triggers.length === 0) return;
  const permission = await Notifications.getPermissionsAsync().catch(() => null);
  if (permission?.status !== 'granted') return;
  const byHabit = new Map();
  plan.triggers.forEach((item) => {
    byHabit.set(item.habitId, [...(byHabit.get(item.habitId) ?? []), item]);
  });
  await Promise.all(
    Array.from(byHabit.entries()).map(async ([habitId, items]) => {
      try {
        const ids = await scheduleTriggers(Notifications, items);
        await AsyncStorage.setItem(storageKey(habitId), JSON.stringify(ids));
      } catch {
        // One failing habit must not block the others.
      }
    }),
  );
}

export async function getStreakReminderEnabled() {
  const value = await AsyncStorage.getItem(STREAK_REMINDER_PREF_KEY).catch(() => null);
  return value !== 'false';
}

export async function setStreakReminderEnabled(enabled) {
  await AsyncStorage.setItem(STREAK_REMINDER_PREF_KEY, enabled ? 'true' : 'false').catch(() => undefined);
}

/** Cancels and (when due) reschedules the single 20:30 streak-risk notification. No-op in Expo Go. */
export async function syncStreakRiskReminder(streak) {
  const Notifications = getNotifications();
  if (!Notifications) return false;
  try {
    await Notifications.cancelScheduledNotificationAsync(STREAK_RISK_ID).catch(() => undefined);
    const enabled = await getStreakReminderEnabled();
    const plan = planStreakRisk(streak, new Date(), enabled);
    if (!plan) return false;
    const permission = await Notifications.getPermissionsAsync();
    if (permission.status !== 'granted') return false;
    await Notifications.scheduleNotificationAsync({
      identifier: STREAK_RISK_ID,
      content: { title: plan.title, body: plan.body, sound: 'default' },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: plan.at,
        channelId: CHANNEL_ID,
      },
    });
    return true;
  } catch {
    return false;
  }
}
