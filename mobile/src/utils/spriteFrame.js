/**
 * Frame index maths for the sprite sheet clock. These run as worklets on the UI thread
 * (the 'worklet' directive is a plain string statement under Node, so the tests can import them).
 *
 * A state's frames are spread over `pages` sheet images of `cols` x `rows` cells each, row-major: frame `f` is on page
 * `floor(f / (cols * rows))`, in cell `f % (cols * rows)` of that page. A 32-frame state is 2 pages of 4 x 4.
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

/**
 * Page, column and row of a frame. Without `rows` the sheet is a single page of `cols` columns and any number of rows
 * (the old one-sheet layout); with `rows` every `cols * rows` frames start a new page.
 */
export function getSpriteCell(frame, cols, rows) {
  'worklet';
  const perPage = rows > 0 ? cols * rows : Number.MAX_SAFE_INTEGER;
  const page = Math.floor(frame / perPage);
  const local = frame - page * perPage;
  return { page, col: local % cols, row: Math.floor(local / cols) };
}

/** Number of sheet pages `frames` frames need on a `cols` x `rows` grid. */
export function getSpritePageCount(frames, cols, rows) {
  return Math.max(1, Math.ceil(frames / (cols * rows)));
}

/** The sheet pages of a manifest entry (state or accessory layer): `pages`, or the old single `sheet`, or none. */
export function getSpritePages(entry) {
  if (Array.isArray(entry?.pages)) return entry.pages;
  if (entry?.sheet) return [entry.sheet];
  return [];
}
