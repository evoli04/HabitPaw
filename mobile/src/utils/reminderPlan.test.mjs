import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_BODY_LENGTH,
  REMINDER_LINES,
  REMINDER_TITLES,
  STREAK_RISK_FREEZE_LINE,
  STREAK_RISK_LINES,
  canRotate,
  fillHabitLine,
  planAllReminders,
  planHabit,
  planStreakRisk,
} from './reminderPlan.js';

const fmt = (v) => v ?? '';
const habit = (id, frequency = 'daily', extra = {}) => ({
  id, title: 'Su iç', frequency, reminderTime: '09:00', isActive: true, ...extra,
});

test('trigger counts per frequency', () => {
  assert.equal(planHabit(habit('a', 'daily'), '09:00', true).length, 7);
  assert.equal(planHabit(habit('a', 'weekdays'), '09:00', true).length, 5);
  assert.equal(planHabit(habit('a', 'weekends'), '09:00', true).length, 2);
});

test('{h} is substituted and no placeholder remains', () => {
  const t = planHabit(habit('a'), '09:00', true);
  for (const x of t) {
    assert.ok(x.body.includes('Su iç'));
    assert.ok(!x.body.includes('{'));
  }
});

test('no identical line twice in a row, including week wrap', () => {
  for (const id of ['1', '2', 'abc', 'f3a9-uuid', '77']) {
    const t = planHabit(habit(id), '09:00', true);
    for (let i = 0; i < t.length; i += 1) {
      assert.notEqual(t[i].body, t[(i + 1) % t.length].body);
    }
    assert.equal(new Set(t.map((x) => x.body)).size, 7);
  }
});

test('different habits rotate differently, same habit is deterministic', () => {
  const a = planHabit(habit('a'), '09:00', true).map((x) => x.body);
  assert.deepEqual(a, planHabit(habit('a'), '09:00', true).map((x) => x.body));
  const others = ['b', 'c', 'd', 'e'].map((id) => planHabit(habit(id), '09:00', true)[0].body);
  assert.ok(others.some((b) => b !== a[0]));
});

test('every line stays within 120 characters even with a 100 character name', () => {
  const long = 'ş'.repeat(100);
  for (const line of REMINDER_LINES) {
    assert.ok(fillHabitLine(line, long).length <= MAX_BODY_LENGTH, line);
  }
  assert.ok(REMINDER_TITLES.length >= 4);
});

test('fallback above 56 triggers', () => {
  const few = Array.from({ length: 8 }, (_, i) => habit(`h${i}`)); // 56
  assert.equal(planAllReminders(few, fmt).mode, 'rotating');
  assert.equal(planAllReminders(few, fmt).triggers.length, 56);
  const many = [...few, habit('h9')]; // 63
  const plan = planAllReminders(many, fmt);
  assert.equal(plan.mode, 'fallback');
  assert.equal(plan.triggers.length, 9); // one DAILY each
  assert.ok(plan.triggers.every((x) => x.weekday === null));
  const mixed = planAllReminders([...few, habit('w', 'weekdays')], fmt);
  assert.equal(mixed.mode, 'fallback');
  assert.equal(mixed.triggers.filter((x) => x.habitId === 'w').length, 5);
  assert.equal(new Set(mixed.triggers.filter((x) => x.habitId === 'w').map((x) => x.body)).size, 1);
});

test('habits without reminder or inactive are skipped; canRotate', () => {
  const plan = planAllReminders([habit('a', 'daily', { reminderTime: null }), habit('b', 'daily', { isActive: false })], fmt);
  assert.equal(plan.triggers.length, 0);
  assert.equal(canRotate(habit('a'), 49), true);
  assert.equal(canRotate(habit('a'), 50), false);
});

const at = (h, m = 0) => new Date(2026, 11, 10, h, m, 0, 0);
const st = (o) => ({ current: 5, completedToday: false, freezes: { held: 0 }, ...o });

test('streak risk 20:30 decision table', () => {
  assert.equal(planStreakRisk(st({}), at(12), false), null);
  assert.equal(planStreakRisk(null, at(12)), null);
  assert.equal(planStreakRisk(st({ current: 0 }), at(12)), null);
  const today = planStreakRisk(st({}), at(12));
  assert.equal(today.at.getDate(), 10);
  assert.equal(today.at.getHours(), 20);
  assert.equal(today.at.getMinutes(), 30);
  assert.ok(today.body.includes('5'));
  assert.ok(!today.body.includes('{'));
  assert.equal(planStreakRisk(st({}), at(20, 29)).at.getDate(), 10);
  assert.equal(planStreakRisk(st({}), at(20, 30)), null);
  assert.equal(planStreakRisk(st({}), at(22)), null);
  const tomorrow = planStreakRisk(st({ completedToday: true }), at(22));
  assert.equal(tomorrow.at.getDate(), 11);
  assert.equal(planStreakRisk(st({ completedToday: true }), at(9)).at.getDate(), 11);
});

test('streak risk lines <=120 chars; freeze line only with freezes', () => {
  for (const l of STREAK_RISK_LINES) assert.ok(l.replace('{n}', '365').length <= MAX_BODY_LENGTH);
  assert.ok(STREAK_RISK_FREEZE_LINE.length <= MAX_BODY_LENGTH);
  for (let n = 1; n < 60; n += 1) {
    assert.ok(planStreakRisk(st({ current: n }), at(9)).body !== STREAK_RISK_FREEZE_LINE);
  }
  let seen = false;
  for (let n = 1; n < 200; n += 1) {
    if (planStreakRisk(st({ current: n, freezes: { held: 1 } }), at(9)).body === STREAK_RISK_FREEZE_LINE) seen = true;
  }
  assert.ok(seen);
});
