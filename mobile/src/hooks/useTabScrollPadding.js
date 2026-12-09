import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout, spacing } from '../theme/spacing';

export function useTabScrollPadding({ hasAiButton = false } = {}) {
  const insets = useSafeAreaInsets();
  const tabOffset = Math.max(insets.bottom, layout.tabBarBottomGap);
  const aiExtra = hasAiButton ? layout.aiButtonGap + layout.aiButtonHeight : 0;
  const scrollBottomPadding = tabOffset + layout.tabBarHeight + aiExtra + spacing.lg;

  return {
    tabOffset,
    scrollBottomPadding,
  };
}
