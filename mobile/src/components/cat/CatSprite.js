import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { catManifest } from '../../assets/catManifest';
import {
  getSpriteCell,
  getSpriteFrame,
  getSpriteStartMs,
  isSpriteFinished,
} from '../../utils/spriteFrame';

// Longest step the clock accepts in one frame, so a stall (GC, resume from pause) never skips a whole loop.
const MAX_FRAME_STEP_MS = 64;
// The poster stays under the sheet this long after the sheet reports loaded, so the swap never shows a hole.
const POSTER_HIDE_DELAY_MS = 40;

/**
 * One viewport onto a sprite sheet: an overflow-hidden box the size of a single cell, with the full-grid image
 * inside it, moved by a transform. The frame comes from a shared value, so a frame change never re-renders React.
 */
function SheetLayer({ frame, source, cols, rows, width, height, onLoad, onError, style }) {
  const imageStyle = useAnimatedStyle(() => {
    const { col, row } = getSpriteCell(frame.value, cols);
    return { transform: [{ translateX: -col * width }, { translateY: -row * height }] };
  });

  return (
    <View pointerEvents="none" style={[{ width, height, overflow: 'hidden' }, style]}>
      <Animated.Image
        source={source}
        resizeMode="stretch"
        resizeMethod="scale"
        fadeDuration={0}
        onLoad={onLoad}
        onError={onError}
        style={[{ position: 'absolute', left: 0, top: 0, width: cols * width, height: rows * height }, imageStyle]}
      />
    </View>
  );
}

/**
 * Frame clock on the UI thread. Accumulates elapsed time while active, writes the frame shared value only when the
 * frame index changes, and calls `onEnd` once when a one-shot has played through.
 */
function useSpriteClock({ frames, fps, loop, startFrame, active, onEnd }) {
  const frame = useSharedValue(startFrame);
  const elapsed = useSharedValue(getSpriteStartMs(startFrame, fps));
  const finished = useSharedValue(false);
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;
  const handleEnd = useCallback(() => onEndRef.current?.(), []);

  const tick = useCallback(
    (info) => {
      'worklet';
      if (finished.value) return;
      const next = elapsed.value + Math.min(info.timeSincePreviousFrame ?? 0, MAX_FRAME_STEP_MS);
      elapsed.value = next;
      if (isSpriteFinished(next, fps, frames, loop)) {
        finished.value = true;
        scheduleOnRN(handleEnd);
        return;
      }
      const current = getSpriteFrame(next, fps, frames, loop);
      if (current !== frame.value) frame.value = current;
    },
    [elapsed, finished, fps, frame, frames, handleEnd, loop],
  );

  const clock = useFrameCallback(tick, false);
  useEffect(() => {
    clock.setActive(active);
    return () => clock.setActive(false);
  }, [active, clock]);

  return frame;
}

/**
 * The 3D cat in one state, `size` dp square.
 * - Poster (a single WebP) is always the bottom layer.
 * - Unless `posterOnly`, the 4x4 sheet plays on top at the manifest fps (loop, or once with `onEnd`) and the poster
 *   is hidden once the sheet is ready. A sheet that fails to load leaves the poster in place.
 * - One-shot states (`cheer`) keep their poster hidden while the sheet loads: the poster is a mid-jump pose, so showing it
 *   and then snapping to frame 0 would glitch. `onReady` fires once the layer has something correct to show (loops:
 *   immediately, with the poster; one-shots: when the sheet is loaded, failed, or in poster mode).
 * - `paused` freezes the clock (unfocused screen, app in background, layer being faded out).
 * - `accessoryId` adds the accessory layer for this state from `catManifest.accessories[id][state]`, positioned by its
 *   bbox (512 px cat frame space, scaled by size / 512) above the cat and driven by the same frame clock. In poster mode
 *   the accessory's own poster is drawn instead. A `null` / missing layer (e.g. most accessories in `peek`) draws nothing.
 *   The clock waits for the accessory sheet too, so cat and accessory never run out of step.
 */
function CatSprite({ state, size, posterOnly = false, paused = false, accessoryId = null, onEnd, onReady, style }) {
  const entry = catManifest.states[state] ?? catManifest.states.neutral;
  const accessory = accessoryId ? catManifest.accessories?.[accessoryId]?.[state] ?? null : null;
  const [sheetReady, setSheetReady] = useState(false);
  const [sheetFailed, setSheetFailed] = useState(false);
  const [posterHidden, setPosterHidden] = useState(false);
  // Outcome of the accessory sheet for one accessory id: it either loaded or failed (then its poster stays).
  const [accessoryLoad, setAccessoryLoad] = useState({ id: null, failed: false });
  const usingSheet = !posterOnly && Boolean(entry.sheet) && !sheetFailed;
  const startFrame = entry.loop ? entry.posterFrame : 0;
  const accessorySettled = !accessory || accessoryLoad.id === accessoryId;
  const accessorySheetFailed = accessoryLoad.id === accessoryId && accessoryLoad.failed;
  const accessoryUsingSheet = Boolean(accessory) && usingSheet && !accessorySheetFailed;
  const sheetsReady = sheetReady && (!usingSheet || accessorySettled);

  const frame = useSpriteClock({
    frames: entry.frames,
    fps: entry.fps,
    loop: entry.loop,
    startFrame,
    active: usingSheet && sheetsReady && !paused,
    onEnd,
  });

  useEffect(() => {
    if (!usingSheet) {
      setSheetReady(false);
      setPosterHidden(false);
      return undefined;
    }
    if (!sheetsReady) return undefined;
    const timer = setTimeout(() => setPosterHidden(true), POSTER_HIDE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [usingSheet, sheetsReady]);

  const ready = entry.loop || !usingSheet || sheetsReady;
  useEffect(() => {
    if (ready) onReady?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const handleSheetLoad = useCallback(() => setSheetReady(true), []);
  const handleSheetError = useCallback(() => {
    setSheetFailed(true);
    if (!entry.loop) onEnd?.();
  }, [entry.loop, onEnd]);
  const handleAccessoryLoad = useCallback(() => setAccessoryLoad({ id: accessoryId, failed: false }), [accessoryId]);
  const handleAccessoryError = useCallback(() => setAccessoryLoad({ id: accessoryId, failed: true }), [accessoryId]);

  const k = size / entry.cell;
  const accessoryBox = accessory
    ? { left: accessory.bbox[0] * k, top: accessory.bbox[1] * k, width: accessory.bbox[2] * k, height: accessory.bbox[3] * k }
    : null;

  // The accessory poster follows the cat poster rule (hidden once the sheet plays; a one-shot poster is a mid-jump pose,
  // so it stays hidden while the sheet loads) but only after the accessory sheet itself has loaded.
  const accessoryPosterHidden =
    accessoryUsingSheet && (entry.loop ? posterHidden && accessoryLoad.id === accessoryId : true);

  return (
    <View pointerEvents="none" style={[{ width: size, height: size }, style]}>
      <Image
        source={entry.poster}
        resizeMode="contain"
        fadeDuration={0}
        style={[styles.layer, { width: size, height: size }, usingSheet && (posterHidden || !entry.loop) && styles.hidden]}
      />
      {usingSheet ? (
        <SheetLayer
          frame={frame}
          source={entry.sheet}
          cols={entry.cols}
          rows={entry.rows}
          width={size}
          height={size}
          onLoad={handleSheetLoad}
          onError={handleSheetError}
          style={styles.layer}
        />
      ) : null}
      {accessoryBox ? (
        <Image
          source={accessory.poster}
          resizeMode="stretch"
          fadeDuration={0}
          style={[styles.layer, accessoryBox, accessoryPosterHidden && styles.hidden]}
        />
      ) : null}
      {accessoryBox && accessoryUsingSheet ? (
        <SheetLayer
          frame={frame}
          source={accessory.sheet}
          cols={accessory.cols}
          rows={accessory.rows}
          width={accessoryBox.width}
          height={accessoryBox.height}
          onLoad={handleAccessoryLoad}
          onError={handleAccessoryError}
          style={[styles.layer, { left: accessoryBox.left, top: accessoryBox.top }]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: { opacity: 0 },
  layer: { position: 'absolute', left: 0, top: 0 },
});

export default memo(CatSprite);
