/**
 * Frame index maths for the sprite sheet clock. These run as worklets on the UI thread
 * (the 'worklet' directive is a plain string statement under Node, so the tests can import them).
 */

/** Frame to show after `elapsedMs` of playback. Loops wrap; one-shots hold the last frame. */
export function getSpriteFrame(elapsedMs, fps, frames, loop) {
  'worklet';
  if (!(fps > 0) || !(frames > 0)) return 0;
  const index = Math.floor((Math.max(0, elapsedMs) * fps) / 1000);
  return loop ? index % frames : Math.min(index, frames - 1);
}

/** A one-shot is finished once its last frame has been on screen for a full frame duration. */
export function isSpriteFinished(elapsedMs, fps, frames, loop) {
  'worklet';
  if (loop || !(fps > 0)) return false;
  return Math.floor((Math.max(0, elapsedMs) * fps) / 1000) >= frames;
}

/** Elapsed time (ms) at which playback should start so the first shown frame is `startFrame`. */
export function getSpriteStartMs(startFrame, fps) {
  'worklet';
  return fps > 0 ? ((startFrame + 0.001) * 1000) / fps : 0;
}

/** Column and row of a frame inside a `cols`-wide sheet grid. */
export function getSpriteCell(frame, cols) {
  'worklet';
  return { col: frame % cols, row: Math.floor(frame / cols) };
}
