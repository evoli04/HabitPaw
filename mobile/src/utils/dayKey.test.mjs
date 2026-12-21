import assert from 'node:assert/strict';
import test from 'node:test';
import { getDayKey } from './dayKey.js';

test('stays the same within a day and changes at midnight', () => {
  assert.equal(getDayKey(new Date(2026, 11, 16, 0, 0)), getDayKey(new Date(2026, 11, 16, 23, 59)));
  assert.notEqual(getDayKey(new Date(2026, 11, 16, 23, 59)), getDayKey(new Date(2026, 11, 17, 0, 0)));
});

test('changes with the time zone even if the Date has not caught up', () => {
  const now = new Date(2026, 11, 16, 12, 0);
  assert.notEqual(getDayKey(now, 'Europe/Istanbul'), getDayKey(now, 'Pacific/Pago_Pago'));
});
