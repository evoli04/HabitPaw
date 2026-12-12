import assert from 'node:assert/strict';
import test from 'node:test';
import { CAT_STATES, isPosterOnly, POSTER_ONLY_MAX_DP, resolveCatSize, resolveCatState } from './catState.js';
import { getSpriteCell, getSpriteFrame, getSpriteStartMs, isSpriteFinished } from './spriteFrame.js';
import { getCatMood } from './catMood.js';

test('resolveCatState passes known states through', () => {
  for (const state of CAT_STATES) assert.equal(resolveCatState(state), state);
});

test('resolveCatState maps the old PNG mood names', () => {
  assert.equal(resolveCatState('sleeping'), 'sleepy');
  assert.equal(resolveCatState('celebrating'), 'excited');
  assert.equal(resolveCatState('  Happy '), 'happy');
});

test('resolveCatState falls back to neutral for unknown or missing values', () => {
  assert.equal(resolveCatState('angry'), 'neutral');
  assert.equal(resolveCatState(undefined), 'neutral');
  assert.equal(resolveCatState(null), 'neutral');
  assert.equal(resolveCatState(42), 'neutral');
});

test('every mood getCatMood can return resolves to the same state', () => {
  const samples = [[0, 0, 12], [0, 3, 12], [1, 5, 23], [2, 5, 12], [4, 5, 12], [5, 5, 12]];
  const seen = new Set(samples.map(([done, total, hour]) => getCatMood(done, total, hour)));
  assert.deepEqual([...seen].sort(), ['excited', 'happy', 'neutral', 'sad', 'sleepy']);
  for (const mood of seen) assert.equal(resolveCatState(mood), mood);
});

test('resolveCatSize: sizeDp wins, small is 88, large follows the viewport', () => {
  assert.equal(resolveCatSize({ sizeDp: 245.4 }), 245);
  assert.equal(resolveCatSize({ size: 'small' }), 88);
  assert.equal(resolveCatSize({ size: 'small', sizeDp: 40 }), 40);
  assert.equal(resolveCatSize({ width: 392, height: 800 }), 267); // 0.68 * 392
  assert.equal(resolveCatSize({ width: 600, height: 1200 }), 300);
  assert.equal(resolveCatSize({ prominent: true, width: 392, height: 800 }), 336); // min(361, 336, 390)
  assert.equal(resolveCatSize({ prominent: true, width: 1000, height: 2000 }), 390);
});

test('isPosterOnly: small, still, reduced motion or missing sheet', () => {
  assert.equal(isPosterOnly({ sizeDp: 300 }), false);
  assert.equal(isPosterOnly({ sizeDp: POSTER_ONLY_MAX_DP }), true);
  assert.equal(isPosterOnly({ sizeDp: 88 }), true);
  assert.equal(isPosterOnly({ sizeDp: 300, animated: false }), true);
  assert.equal(isPosterOnly({ sizeDp: 300, reduced: true }), true);
  assert.equal(isPosterOnly({ sizeDp: 300, hasSheet: false }), true);
});

test('getSpriteFrame loops at the sheet length', () => {
  assert.equal(getSpriteFrame(0, 10, 16, true), 0);
  assert.equal(getSpriteFrame(99, 10, 16, true), 0);
  assert.equal(getSpriteFrame(100, 10, 16, true), 1);
  assert.equal(getSpriteFrame(1599, 10, 16, true), 15);
  assert.equal(getSpriteFrame(1600, 10, 16, true), 0);
  assert.equal(getSpriteFrame(3450, 10, 16, true), 2);
});

test('getSpriteFrame holds the last frame of a one-shot and reports the end once it has played', () => {
  assert.equal(getSpriteFrame(1000, 12, 16, false), 12);
  assert.equal(getSpriteFrame(5000, 12, 16, false), 15);
  assert.equal(isSpriteFinished(1300, 12, 16, false), false);
  assert.equal(isSpriteFinished(1334, 12, 16, false), true); // 16 / 12 fps = 1333.3 ms
  assert.equal(isSpriteFinished(99999, 12, 16, true), false); // loops never finish
});

test('getSpriteFrame guards bad input', () => {
  assert.equal(getSpriteFrame(-50, 10, 16, true), 0);
  assert.equal(getSpriteFrame(500, 0, 16, true), 0);
  assert.equal(getSpriteFrame(500, 10, 0, true), 0);
});

test('getSpriteStartMs lands inside the requested frame', () => {
  for (const frame of [0, 3, 15]) {
    assert.equal(getSpriteFrame(getSpriteStartMs(frame, 10), 10, 16, true), frame);
  }
});

test('getSpriteCell walks the grid row by row (page 0)', () => {
  assert.deepEqual(getSpriteCell(0, 4, 4), { page: 0, col: 0, row: 0 });
  assert.deepEqual(getSpriteCell(5, 4, 4), { page: 0, col: 1, row: 1 });
  assert.deepEqual(getSpriteCell(15, 4, 4), { page: 0, col: 3, row: 3 });
  assert.deepEqual(getSpriteCell(5, 4), { page: 0, col: 1, row: 1 });
});
