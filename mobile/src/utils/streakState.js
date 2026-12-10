/**
 * Pure helpers that turn the `GET /gamification/streak` payload into display state.
 * Kept free of React/React Native imports so they can be unit tested with `node --test`.
 */

/**
 * @param {object|null|undefined} streak GET /gamification/streak payload
 * @param {string} today Local YYYY-MM-DD (usually `streak.today`)
 * @returns {'completed'|'atRisk'|'idle'|'frozen'|'empty'}
 */
export function getStreakVisualState(streak) {
  if (!streak || typeof streak.current !== 'number') return 'empty';
  const current = streak.current;
  if (current <= 0) return 'empty';
  if (streak.completedToday) return 'completed';
  if (streak.willConsumeFreezes > 0) return 'frozen';
  if (streak.atRisk) return 'atRisk';
  return 'idle';
}

/** True when a freeze covered today or yesterday (shows the small snow marker). */
export function hasRecentFreeze(streak) {
  if (!streak || !Array.isArray(streak.recentFreezeDates) || !streak.today) return false;
  const yesterday = shiftDateKey(streak.today, -1);
  return streak.recentFreezeDates.some((d) => d === streak.today || d === yesterday);
}

export function shiftDateKey(dateKey, days) {
  const [y, m, d] = String(dateKey).split('-').map(Number);
  const date = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Screen reader label for the streak counter. */
export function getStreakAccessibilityLabel(streak) {
  if (!streak || typeof streak.current !== 'number') return 'Seri bilgisi yükleniyor';
  const state = getStreakVisualState(streak);
  const base = `Seri: ${streak.current} gün.`;
  let status;
  switch (state) {
    case 'completed':
      status = 'Bugün tamamlandı.';
      break;
    case 'frozen':
      status = 'Bugün henüz tamamlanmadı, dondurma seriyi koruyacak.';
      break;
    case 'atRisk':
      status = 'Bugün henüz tamamlanmadı, seri risk altında.';
      break;
    case 'idle':
      status = 'Bugün henüz tamamlanmadı.';
      break;
    default:
      status = 'Bir alışkanlık tamamlayarak seri başlat.';
  }
  return `${base} ${status} Detaylar için dokun`;
}

/**
 * Applies the `gamification` block of a complete response onto a cached streak payload.
 * The server stays authoritative (a refetch follows); this just makes the counter update instantly.
 */
export function applyCompleteToStreak(prev, gamification) {
  if (!prev || !gamification?.streak) return prev;
  const { streak } = gamification;
  const held = typeof streak.freezesHeld === 'number' ? streak.freezesHeld : prev.freezes?.held;
  return {
    ...prev,
    current: streak.current,
    longest: Math.max(prev.longest ?? 0, streak.longest ?? 0),
    completedToday: true,
    atRisk: false,
    broken: false,
    willConsumeFreezes: 0,
    freezes: prev.freezes ? { ...prev.freezes, held } : prev.freezes,
    recentFreezeDates:
      Array.isArray(streak.freezesConsumed) && streak.freezesConsumed.length > 0
        ? Array.from(new Set([...(prev.recentFreezeDates ?? []), ...streak.freezesConsumed]))
        : prev.recentFreezeDates,
  };
}
