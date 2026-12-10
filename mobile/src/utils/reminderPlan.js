/**
 * Pure planning helpers for Paw's notifications. No React Native imports so they run under `node --test`.
 *
 * Habit reminders: one WEEKLY trigger per scheduled weekday, each with a different line, so reminders
 * keep arriving even when the app is not opened for days. When the trigger budget (iOS keeps at most
 * 64 pending notifications) would be exceeded, habits fall back to the old single DAILY/WEEKLY trigger.
 * Streak risk: one DATE notification at 20:30 local time.
 */

export const MAX_REMINDER_TRIGGERS = 56;
export const STREAK_RISK_HOUR = 20;
export const STREAK_RISK_MINUTE = 30;
export const MAX_BODY_LENGTH = 120;
const MAX_NAME_LENGTH = 40;

export const REMINDER_TITLES = ['Paw seni bekliyor 🐾', 'Miyav!', 'Küçük hatırlatma', "Paw'dan not"];

export const REMINDER_LINES = [
  'Miyav! {h} zamanı geldi, ben hazırım 🐾',
  'Patilerimi hazırladım; {h} için sıra sende!',
  'Küçük bir adım, büyük bir mırlama: {h}.',
  'Ben Paw. {h} seni bekliyor, ben de seni.',
  'Kuyruğumu sallıyorum: {h} vakti!',
  'Bugün de birlikte yapalım mı? {h} 🐱',
  'Şşş… {h} için en güzel an şimdi.',
  'Bir mırıltı kadar kolay: {h}.',
  'Sana güveniyorum. {h} bitince birlikte kutlarız!',
  'Pençe pençe ilerliyoruz. Sıradaki: {h}.',
];

export const STREAK_RISK_TITLES = ['Serin tehlikede 🔥', 'Paw endişeli'];

export const STREAK_RISK_LINES = [
  '{n} günlük serini kaybetmek istemiyorum; bir alışkanlık yeter 🐾',
  'Gece olmadan bir tanecik tamamla, {n} günlük seriyi birlikte koruyalım.',
  'Miyav… bugün henüz hiçbir şey yapmadık. {n} günlük seri için hâlâ vaktimiz var!',
  'Gözlerim kapanmadan bir alışkanlık yapalım mı? Serin {n} gün, bozulmasın.',
  'Son çağrı! Tek bir tamamlama {n} günlük emeğini kurtarır 🐾',
];

/** Only used when the user holds a streak freeze. */
export const STREAK_RISK_FREEZE_LINE =
  'Bozulsa da cebinde ❄️ var ama ben seni kendi gücünle görmek isterim.';

// Expo weekday numbers: 1 = Sunday ... 7 = Saturday.
const DAILY_WEEKDAYS = [2, 3, 4, 5, 6, 7, 1];
const WEEKDAY_WEEKDAYS = [2, 3, 4, 5, 6];
const WEEKEND_WEEKDAYS = [7, 1];

export function weekdaysForFrequency(frequency) {
  if (frequency === 'weekdays') return WEEKDAY_WEEKDAYS;
  if (frequency === 'weekends') return WEEKEND_WEEKDAYS;
  return DAILY_WEEKDAYS;
}

/** Stable non-negative 32-bit hash (FNV-1a). */
export function hashSeed(value) {
  let hash = 2166136261;
  const text = String(value ?? '');
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function shortenName(name) {
  const text = String(name ?? '').trim().replace(/\s+/g, ' ');
  const chars = Array.from(text);
  return chars.length > MAX_NAME_LENGTH ? `${chars.slice(0, MAX_NAME_LENGTH - 1).join('')}…` : text;
}

export function fillHabitLine(template, habitName) {
  return template.replaceAll('{h}', shortenName(habitName));
}

export function fillStreakLine(template, days) {
  return template.replaceAll('{n}', String(days));
}

/** Parses "HH:MM" into numbers, or null. */
export function parseTime(time) {
  const match = /^(\d{2}):(\d{2})$/.exec(String(time ?? ''));
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

/** Number of triggers the rotating plan needs for a habit. */
export function rotatingTriggerCount(habit) {
  return weekdaysForFrequency(habit?.frequency).length;
}

/** Number of triggers the fallback plan needs (single DAILY, or one WEEKLY per weekday for the old scheme). */
export function fallbackTriggerCount(habit) {
  return habit?.frequency === 'weekdays' || habit?.frequency === 'weekends'
    ? weekdaysForFrequency(habit.frequency).length
    : 1;
}

/**
 * Plans the triggers of one habit.
 * @param {{id: string|number, title: string, frequency?: string}} habit
 * @param {string} time "HH:MM"
 * @param {boolean} rotate true: one WEEKLY trigger per weekday with its own line; false: fallback
 * @returns {Array<{habitId: string, weekday: number|null, hour: number, minute: number, title: string, body: string}>}
 *   `weekday: null` means a DAILY trigger.
 */
export function planHabit(habit, time, rotate) {
  const parsed = parseTime(time);
  if (!habit || habit.id == null || !parsed) return [];
  const habitId = String(habit.id);
  const seed = hashSeed(habitId);
  const days = weekdaysForFrequency(habit.frequency);
  const make = (weekday, lineIndex, titleIndex) => ({
    habitId,
    weekday,
    hour: parsed.hour,
    minute: parsed.minute,
    title: REMINDER_TITLES[titleIndex % REMINDER_TITLES.length],
    body: fillHabitLine(REMINDER_LINES[lineIndex % REMINDER_LINES.length], habit.title),
  });

  if (rotate) {
    // Consecutive pool positions, so neighbouring days (and the wrap from last to first) never match.
    return days.map((weekday, index) => make(weekday, seed + index, (seed >>> 4) + index));
  }
  const line = seed;
  const title = seed >>> 4;
  const isDaily = habit.frequency !== 'weekdays' && habit.frequency !== 'weekends';
  return isDaily ? [make(null, line, title)] : days.map((weekday) => make(weekday, line, title));
}

/**
 * Plans every habit that has a reminder.
 * Rotation is used while the total stays within `maxTriggers`; otherwise all habits fall back.
 * @param {Array<{id, title, frequency, reminderTime, isActive}>} habits
 * @param {(value: unknown) => string} formatTime converts `reminderTime` to "HH:MM" ('' when none)
 */
export function planAllReminders(habits, formatTime, maxTriggers = MAX_REMINDER_TRIGGERS) {
  const withReminder = (Array.isArray(habits) ? habits : [])
    .map((habit) => ({ habit, time: formatTime(habit?.reminderTime) }))
    .filter(({ habit, time }) => habit && habit.isActive !== false && parseTime(time));
  const total = withReminder.reduce((sum, { habit }) => sum + rotatingTriggerCount(habit), 0);
  const rotate = total <= maxTriggers;
  return {
    mode: rotate ? 'rotating' : 'fallback',
    triggers: withReminder.flatMap(({ habit, time }) => planHabit(habit, time, rotate)),
  };
}

/** Whether one habit can use rotation given the triggers already used by other habits. */
export function canRotate(habit, usedTriggers, maxTriggers = MAX_REMINDER_TRIGGERS) {
  return usedTriggers + rotatingTriggerCount(habit) <= maxTriggers;
}

const pad = (value) => String(value).padStart(2, '0');

export function localDateKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Decides whether and when the evening streak-risk notification fires.
 * - no streak (`current < 1`) or switch off: none
 * - streak alive, not completed today, before 20:30: today 20:30
 * - streak alive, completed today: tomorrow 20:30
 * - not completed and 20:30 has passed: none (the day is over)
 * @param {object|null} streak GET /gamification/streak payload
 * @param {Date} now
 * @param {boolean} enabled the Profil switch
 * @returns {{at: Date, title: string, body: string}|null}
 */
export function planStreakRisk(streak, now, enabled = true) {
  if (!enabled || !streak || typeof streak.current !== 'number' || streak.current < 1) return null;
  const todayAt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), STREAK_RISK_HOUR, STREAK_RISK_MINUTE, 0, 0);
  let at;
  if (streak.completedToday) {
    at = new Date(todayAt.getFullYear(), todayAt.getMonth(), todayAt.getDate() + 1, STREAK_RISK_HOUR, STREAK_RISK_MINUTE, 0, 0);
  } else if (now.getTime() < todayAt.getTime()) {
    at = todayAt;
  } else {
    return null;
  }
  const seed = hashSeed(`${localDateKey(at)}:${streak.current}`);
  const held = streak.freezes?.held ?? 0;
  const pool = held > 0 ? [...STREAK_RISK_LINES, STREAK_RISK_FREEZE_LINE] : STREAK_RISK_LINES;
  return {
    at,
    title: STREAK_RISK_TITLES[(seed >>> 4) % STREAK_RISK_TITLES.length],
    body: fillStreakLine(pool[seed % pool.length], streak.current),
  };
}
