import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { ReduceMotion, useReducedMotion } from 'react-native-reanimated';

/**
 * Combines Reanimated's startup reduced-motion flag with AccessibilityInfo updates
 * so animations stay disabled or finish immediately whenever reduced motion is active.
 */
export function useMotionReduced() {
  const reanimatedReduced = useReducedMotion();
  const [a11yReduced, setA11yReduced] = useState(reanimatedReduced);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) {
          setA11yReduced(Boolean(enabled));
        }
      })
      .catch(() => undefined);

    const subscription = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      setA11yReduced(Boolean(enabled));
    });

    return () => {
      mounted = false;
      subscription?.remove?.();
    };
  }, []);

  const reduced = Boolean(reanimatedReduced || a11yReduced);
  const reduceMotionConfig = reduced ? ReduceMotion.Always : ReduceMotion.System;

  return { reduced, reduceMotionConfig };
}
