import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyCompleteToStreak,
  getStreakAccessibilityLabel,
  getStreakVisualState,
  hasRecentFreeze,
  shiftDateKey,
} from './streakState.js';

const base = {
  today: '2026-12-10',
  current: 6,
  longest: 12,
  completedToday: false,
  atRisk: true,
  broken: false,
  willConsumeFreezes: 0,
  freezes: { held: 1, max: 2, price: 200 },
  recentFreezeDates: [],
};

test('visual state selector', () => {
  assert.equal(getStreakVisualState(null), 'empty');
  assert.equal(getStreakVisualState({ ...base, current: 0 }), 'empty');
  assert.equal(getStreakVisualState({ ...base, completedToday: true, atRisk: false }), 'completed');
  assert.equal(getStreakVisualState(base), 'atRisk');
  assert.equal(getStreakVisualState({ ...base, atRisk: false }), 'idle');
  assert.equal(getStreakVisualState({ ...base, willConsumeFreezes: 1 }), 'frozen');
});

test('recent freeze marker covers today and yesterday only', () => {
  assert.equal(hasRecentFreeze({ ...base, recentFreezeDates: ['2026-12-09'] }), true);
  assert.equal(hasRecentFreeze({ ...base, recentFreezeDates: ['2026-12-10'] }), true);
  assert.equal(hasRecentFreeze({ ...base, recentFreezeDates: ['2026-12-03'] }), false);
  assert.equal(hasRecentFreeze(null), false);
});

test('shiftDateKey crosses month and year boundaries', () => {
  assert.equal(shiftDateKey('2026-12-01', -1), '2026-11-30');
  assert.equal(shiftDateKey('2027-01-01', -1), '2026-12-31');
});

test('accessibility label', () => {
  assert.match(getStreakAccessibilityLabel(base), /^Seri: 6 gün\. Bugün henüz tamamlanmadı, seri risk altında\./);
  assert.match(getStreakAccessibilityLabel({ ...base, completedToday: true }), /Bugün tamamlandı\./);
  assert.match(getStreakAccessibilityLabel({ ...base, current: 0 }), /Seri: 0 gün\./);
  assert.match(getStreakAccessibilityLabel(undefined), /yükleniyor/);
});

test('applyCompleteToStreak updates the cached counter', () => {
  const next = applyCompleteToStreak(base, {
    streak: { previous: 6, current: 7, longest: 12, extendedToday: true, freezesConsumed: ['2026-12-08'], freezesHeld: 0 },
  });
  assert.equal(next.current, 7);
  assert.equal(next.completedToday, true);
  assert.equal(next.atRisk, false);
  assert.equal(next.freezes.held, 0);
  assert.deepEqual(next.recentFreezeDates, ['2026-12-08']);
  assert.equal(applyCompleteToStreak(undefined, { streak: {} }), undefined);
  assert.equal(applyCompleteToStreak(base, null), base);
});
