import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Appearance, Image, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { catManifest } from '../../assets/catManifest';
import { ThemeContext } from '../../contexts/ThemeContext';
import { useOptionalShop } from '../../contexts/ShopContext';
import { useAppActive } from '../../hooks/useAppActive';
import { useMotionReduced } from '../../hooks/useMotionReduced';
import { useSafeIsFocused } from '../../hooks/useSafeIsFocused';
import { darkColors, lightColors } from '../../theme/colors';
import { isPosterOnly, resolveCatSize, resolveCatState } from '../../utils/catState';
import { getSpritePages } from '../../utils/spriteFrame';
import CatSprite from './CatSprite';
import { createStyles } from './CatCharacter.styles';

const FADE_MS = 150;
const GLOW_COLOR = '#8F86F0';
const GLOW_OPACITY = 0.4;
const GLOW_MIN_DP = 64;
// A cheer that never reports its end (paused screen, odd failure) is cut off after its length plus this.
const CHEER_GRACE_MS = 3000;

/** Fades its child in over FADE_MS once `ready`; layers that do not fade are simply visible. */
function FadeInLayer({ fade, ready, seq, onDone, children }) {
  const opacity = useSharedValue(fade ? 0 : 1);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));

  useEffect(() => {
    if (!fade || !ready) return;
    opacity.value = withTiming(1, { duration: FADE_MS }, (finished) => {
      if (finished) scheduleOnRN(onDone, seq);
    });
  }, [fade, ready, opacity, onDone, seq]);

  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }, style]}>
      {children}
    </Animated.View>
  );
}

/**
 * The HabitPaw cat (3D pre-rendered sprite, see art/cat3d).
 * - `mood`: neutral | sad | sleepy | happy | excited | peek (legacy names such as sleeping / celebrating still map).
 * - `size`: 'small' (88 dp) | 'large' (responsive), `prominent` for the Home hero, `sizeDp` for an exact size.
 * - `animated={false}`, reduced motion, or a cat of 120 dp or less: still poster only, no sheet is loaded.
 * - `glow={false}`: no dark-theme glow (for cats shown through a clipping window, where the glow would show a hard edge).
 * - `reactionKey`: every increase plays the one-shot `cheer`, then the mood loop resumes.
 * - `accessory`: shop item id; defaults to the equipped item. The 3D accessory layer of the current state is drawn above
 *   the cat on the same frame clock (poster mode: the accessory poster); a state without a layer (`null`) draws nothing.
 * Works without ThemeProvider / ShopProvider / navigation (ErrorBoundary renders it from outside the providers).
 */
function CatCharacter({
  mood = 'neutral',
  size = 'large',
  animated = true,
  glow = true,
  prominent = false,
  reactionKey = 0,
  accessory,
  sizeDp,
  style,
  accessibilityLabel,
}) {
  const theme = useContext(ThemeContext);
  const isDark = theme ? theme.isDark : Appearance.getColorScheme() === 'dark';
  const colors = theme?.colors ?? (isDark ? darkColors : lightColors);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const isFocused = useSafeIsFocused();
  const appActive = useAppActive();
  const { reduced } = useMotionReduced();
  const shopItemId = useOptionalShop()?.equippedItem?.id ?? null;
  const accessoryId = accessory === undefined ? shopItemId : accessory;
  const { width, height } = useWindowDimensions();

  const customSize = Number.isFinite(sizeDp) && sizeDp > 0;
  const catSize = resolveCatSize({ size, sizeDp, prominent, width, height });
  const stageSize = customSize ? catSize : size === 'small' ? 96 : catSize + 12;
  const baseState = resolveCatState(mood);
  const posterOnly = isPosterOnly({ sizeDp: catSize, animated, reduced });
  const paused = !isFocused || !appActive;
  const canCheer = !posterOnly && getSpritePages(catManifest.states.cheer).length > 0;

  // Completion reaction: only increases that happen while mounted play (the initial value is ignored).
  const [cheerRun, setCheerRun] = useState(0);
  const [cheering, setCheering] = useState(false);
  const seenReactionKey = useRef(reactionKey);
  useEffect(() => {
    if (reactionKey === seenReactionKey.current) return;
    const increased = reactionKey > seenReactionKey.current;
    seenReactionKey.current = reactionKey;
    if (increased && canCheer) {
      setCheerRun((run) => run + 1);
      setCheering(true);
    }
  }, [reactionKey, canCheer]);
  useEffect(() => {
    if (posterOnly) setCheering(false);
  }, [posterOnly]);
  useEffect(() => {
    if (!cheering) return undefined;
    const cheer = catManifest.states.cheer;
    const timer = setTimeout(() => setCheering(false), (cheer.frames / cheer.fps) * 1000 + CHEER_GRACE_MS);
    return () => clearTimeout(timer);
  }, [cheering, cheerRun]);
  const handleCheerEnd = useCallback(() => setCheering(false), []);

  // Layer stack: the state being shown plus, during a 150 ms cross-fade, the one it replaces. `seq` keys the layers
  // so the outgoing sprite stays mounted (no restart) while the new one fades in on top.
  const targetId = cheering ? `cheer-${cheerRun}` : baseState;
  const targetState = cheering ? 'cheer' : baseState;
  const [stack, setStack] = useState({ id: targetId, state: targetState, previous: null, seq: 0 });
  const [readySeq, setReadySeq] = useState(0);
  if (stack.id !== targetId) {
    setStack({
      id: targetId,
      state: targetState,
      // A change that lands while the previous one is still fading (mood change and cheer in the same frame) keeps the
      // older, fully visible layer underneath and drops the half-faded one; stacking it would leave a blank gap.
      previous: posterOnly ? null : (stack.previous ?? { state: stack.state, seq: stack.seq }),
      seq: stack.seq + 1,
    });
  }
  const handleFadeDone = useCallback((seq) => {
    setStack((current) => (current.seq === seq && current.previous ? { ...current, previous: null } : current));
  }, []);
  const handleReady = useCallback((seq) => setReadySeq((current) => Math.max(current, seq)), []);

  const currentReady = readySeq >= stack.seq;
  const layers = stack.previous
    ? [{ ...stack.previous, role: 'previous' }, { state: stack.state, seq: stack.seq, role: 'current' }]
    : [{ state: stack.state, seq: stack.seq, role: 'current' }];
  const showStars = !customSize && size !== 'small' && (baseState === 'happy' || baseState === 'excited');
  const showGlow = glow && isDark && catSize >= GLOW_MIN_DP && Boolean(catManifest.glow);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel ?? `HabitPaw kedisi: ${mood}`}
      importantForAccessibility="yes"
      style={[styles.stage, { width: stageSize, height: stageSize }, style]}
    >
      {showGlow ? (
        <Image
          pointerEvents="none"
          source={catManifest.glow}
          tintColor={GLOW_COLOR}
          fadeDuration={0}
          style={[
            styles.glow,
            { width: catSize * 1.35, height: catSize * 1.35, opacity: GLOW_OPACITY },
          ]}
        />
      ) : null}
      {showStars ? (
        <>
          <Text style={[styles.star, styles.starLeft]}>✦</Text>
          <Text style={[styles.star, styles.starRight]}>✦</Text>
          <Text style={[styles.star, styles.starTop]}>✧</Text>
        </>
      ) : null}
      <View
        pointerEvents="none"
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={{ width: catSize, height: catSize }}
      >
        {layers.map((layer) => {
          const isCurrent = layer.role === 'current';
          return (
            <FadeInLayer
              key={layer.seq}
              fade={isCurrent && layer.seq > 0 && Boolean(stack.previous)}
              ready={currentReady}
              seq={layer.seq}
              onDone={handleFadeDone}
            >
              <CatSprite
                state={layer.state}
                size={catSize}
                posterOnly={posterOnly}
                paused={paused || (!isCurrent && currentReady)}
                accessoryId={accessoryId}
                onEnd={isCurrent && layer.state === 'cheer' ? handleCheerEnd : undefined}
                onReady={isCurrent ? () => handleReady(layer.seq) : undefined}
              />
            </FadeInLayer>
          );
        })}
      </View>
    </View>
  );
}

export default memo(CatCharacter);
