import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getSpriteCell,
  getSpriteFrame,
  getSpritePageCount,
  getSpritePages,
  getSpriteStartMs,
  isSpriteFinished,
} from './spriteFrame.js';

// 32-frame states: 4 x 4 cells per page, 2 pages. Loops run at 20 fps (excited 24), the one-shot cheer at 24 fps.
const COLS = 4;
const ROWS = 4;
const FRAMES = 32;

test('getSpriteCell: frame f is on page floor(f / 16), cell f % 16, row-major', () => {
  for (let f = 0; f < FRAMES; f += 1) {
    const cell = getSpriteCell(f, COLS, ROWS);
    assert.equal(cell.page, Math.floor(f / 16), `page of frame ${f}`);
    assert.equal(cell.col, (f % 16) % 4, `col of frame ${f}`);
    assert.equal(cell.row, Math.floor((f % 16) / 4), `row of frame ${f}`);
  }
});

test('getSpriteCell: page boundaries', () => {
  assert.deepEqual(getSpriteCell(0, COLS, ROWS), { page: 0, col: 0, row: 0 });
  assert.deepEqual(getSpriteCell(15, COLS, ROWS), { page: 0, col: 3, row: 3 });
  assert.deepEqual(getSpriteCell(16, COLS, ROWS), { page: 1, col: 0, row: 0 });
  assert.deepEqual(getSpriteCell(31, COLS, ROWS), { page: 1, col: 3, row: 3 });
});

test('getSpriteCell: every frame has its own page and cell', () => {
  const seen = new Set();
  for (let f = 0; f < FRAMES; f += 1) {
    const { page, col, row } = getSpriteCell(f, COLS, ROWS);
    assert.ok(col >= 0 && col < COLS && row >= 0 && row < ROWS, `frame ${f} is inside the grid`);
    seen.add(`${page}:${col}:${row}`);
  }
  assert.equal(seen.size, FRAMES);
});

test('getSpriteCell: without rows it stays the old single page', () => {
  assert.deepEqual(getSpriteCell(0, 4), { page: 0, col: 0, row: 0 });
  assert.deepEqual(getSpriteCell(6, 4), { page: 0, col: 2, row: 1 });
  assert.deepEqual(getSpriteCell(15, 4), { page: 0, col: 3, row: 3 });
});

test('getSpritePageCount and getSpritePages', () => {
  assert.equal(getSpritePageCount(32, 4, 4), 2);
  assert.equal(getSpritePageCount(16, 4, 4), 1);
  assert.equal(getSpritePageCount(17, 4, 4), 2);
  assert.deepEqual(getSpritePages({ pages: ['a', 'b'] }), ['a', 'b']);
  assert.deepEqual(getSpritePages({ sheet: 'one' }), ['one']);
  assert.deepEqual(getSpritePages({ sheet: null }), []);
  assert.deepEqual(getSpritePages({ pages: [] }), []);
  assert.deepEqual(getSpritePages(null), []);
  assert.deepEqual(getSpritePages(undefined), []);
});

test('getSpriteFrame: a 32-frame loop at 20 fps wraps after 1.6 s', () => {
  assert.equal(getSpriteFrame(0, 20, FRAMES, true), 0);
  assert.equal(getSpriteFrame(49, 20, FRAMES, true), 0);
  assert.equal(getSpriteFrame(50, 20, FRAMES, true), 1);
  assert.equal(getSpriteFrame(799, 20, FRAMES, true), 15);
  assert.equal(getSpriteFrame(800, 20, FRAMES, true), 16);
  assert.equal(getSpriteFrame(1599, 20, FRAMES, true), 31);
  assert.equal(getSpriteFrame(1600, 20, FRAMES, true), 0);
  assert.equal(getSpriteFrame(1600 + 800, 20, FRAMES, true), 16);
  assert.equal(getSpriteFrame(10 * 1600 + 25, 20, FRAMES, true), 0);
});

test('getSpriteFrame: the 24 fps loop (excited) wraps after 1.333 s', () => {
  assert.equal(getSpriteFrame(1291, 24, FRAMES, true), 30);
  assert.equal(getSpriteFrame(1292, 24, FRAMES, true), 31);
  assert.equal(getSpriteFrame(1333, 24, FRAMES, true), 31);
  assert.equal(getSpriteFrame(1334, 24, FRAMES, true), 0);
});

test('a one-shot plays 32 frames, holds the last one and then finishes', () => {
  const fps = 24;
  const lastStart = Math.ceil((31 * 1000) / fps); // first ms with frame 31 on screen
  assert.equal(getSpriteFrame(lastStart - 1, fps, FRAMES, false), 30);
  assert.equal(getSpriteFrame(lastStart, fps, FRAMES, false), 31);
  assert.equal(isSpriteFinished(lastStart, fps, FRAMES, false), false);
  assert.equal(isSpriteFinished(1333, fps, FRAMES, false), false, 'frame 31 is still on screen at 1333 ms');
  assert.equal(isSpriteFinished(1334, fps, FRAMES, false), true, 'finished after the last frame has had its full duration');
  assert.equal(getSpriteFrame(5000, fps, FRAMES, false), 31, 'a finished one-shot holds the last frame');
  assert.equal(isSpriteFinished(5000, fps, FRAMES, true), false, 'loops never finish');
});

test('getSpriteStartMs starts a loop on the requested frame, on either page', () => {
  for (const [startFrame, fps] of [[0, 20], [12, 24], [15, 20], [16, 20], [31, 20]]) {
    assert.equal(getSpriteFrame(getSpriteStartMs(startFrame, fps), fps, FRAMES, true), startFrame);
  }
});

test('a 60 Hz clock never skips a frame across the page boundaries or the loop wrap', () => {
  for (const [fps, loop] of [[20, true], [24, true], [24, false]]) {
    const seen = [];
    let elapsed = getSpriteStartMs(0, fps);
    // Three full passes of the animation, stepping like useFrameCallback on a 60 Hz display.
    for (let step = 0; step < Math.ceil(((FRAMES * 3) / fps) * 60); step += 1) {
      elapsed += 1000 / 60;
      if (isSpriteFinished(elapsed, fps, FRAMES, loop)) break;
      const frame = getSpriteFrame(elapsed, fps, FRAMES, loop);
      if (seen[seen.length - 1] !== frame) seen.push(frame);
    }
    for (let i = 1; i < seen.length; i += 1) {
      assert.equal(seen[i], (seen[i - 1] + 1) % FRAMES, `${fps} fps ${loop ? 'loop' : 'once'}: ${seen[i - 1]} -> ${seen[i]}`);
    }
    const pageChanges = seen.filter((f) => f === 0 || f === 16).length;
    assert.ok(pageChanges >= (loop ? 5 : 2), `${fps} fps: page boundaries were crossed (${pageChanges})`);
    if (!loop) assert.equal(seen[seen.length - 1], FRAMES - 1, 'the one-shot ends on its last frame');
  }
});
