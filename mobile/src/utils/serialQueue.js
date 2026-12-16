/**
 * Runs async tasks one at a time, in call order. A failing task rejects its own promise only.
 * A task must not enqueue on the same queue and await it: that would never finish.
 */
export function createSerialQueue() {
  let tail = Promise.resolve();
  return function enqueue(task) {
    const result = tail.then(() => task());
    tail = result.catch(() => undefined);
    return result;
  };
}
