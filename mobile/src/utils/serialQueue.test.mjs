import assert from 'node:assert/strict';
import test from 'node:test';
import { createSerialQueue } from './serialQueue.js';

test('tasks never overlap and keep call order', async () => {
  const enqueue = createSerialQueue();
  const log = [];
  const task = (name, ms) => async () => {
    log.push(`start ${name}`);
    await new Promise((resolve) => setTimeout(resolve, ms));
    log.push(`end ${name}`);
    return name;
  };
  const results = await Promise.all([enqueue(task('a', 15)), enqueue(task('b', 1))]);
  assert.deepEqual(results, ['a', 'b']);
  assert.deepEqual(log, ['start a', 'end a', 'start b', 'end b']);
});

test('a failing task does not block the next one', async () => {
  const enqueue = createSerialQueue();
  const failed = enqueue(async () => {
    throw new Error('izin yok');
  });
  const next = enqueue(async () => 'ok');
  await assert.rejects(failed, /izin yok/);
  assert.equal(await next, 'ok');
});
