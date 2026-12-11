/**
 * Pure helpers for the 3D cat: mood -> sprite state mapping and sizing rules.
 * Kept free of React / React Native imports so they can be unit tested with `node --test`.
 */

// Sprite states the 3D cat is rendered in (art/cat3d). `cheer` is the one-shot completion reaction.
export const CAT_STATES = ['neutral', 'sad', 'sleepy', 'happy', 'excited', 'cheer', 'peek'];

// Legacy mood names (the old PNG file names and earlier call sites) -> sprite state.
const MOOD_ALIASES = {
  sleeping: 'sleepy',
  celebrating: 'excited',
  celebration: 'excited',
  calm: 'neutral',
  curious: 'peek',
  yandan: 'peek',
};

// At or below this size (dp) the cat is a poster: a sheet would cost 16 MB of decoded bitmap for a thumbnail.
export const POSTER_ONLY_MAX_DP = 120;

/** Maps any mood name to a known sprite state; unknown or missing values fall back to `neutral`. */
export function resolveCatState(mood) {
  if (typeof mood !== 'string') return 'neutral';
  const key = mood.trim().toLowerCase();
  if (CAT_STATES.includes(key)) return key;
  return MOOD_ALIASES[key] ?? 'neutral';
}

/**
 * Display size in dp. `sizeDp` wins; then `small` (88); then `prominent` / default responsive sizes
 * (the same formulas the PNG based CatCharacter used).
 */
export function resolveCatSize({ size = 'large', sizeDp, prominent = false, width = 390, height = 800 } = {}) {
  if (Number.isFinite(sizeDp) && sizeDp > 0) return Math.round(sizeDp);
  if (size === 'small') return 88;
  const responsive = prominent
    ? Math.min(width * 0.92, height * 0.42, 390)
    : Math.min(width * 0.68, 300);
  return Math.round(responsive);
}

/** True when the cat must be drawn as a still poster (no sheet is loaded at all). */
export function isPosterOnly({ sizeDp, animated = true, reduced = false, hasSheet = true }) {
  return !animated || reduced || !hasSheet || sizeDp <= POSTER_ONLY_MAX_DP;
}
