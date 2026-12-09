import { layout, spacing } from '../../theme/spacing';

export const AI_BUBBLE_BOTTOM_OFFSET = layout.tabBarHeight + layout.aiButtonGap;
export const AI_BUBBLE_HEIGHT = layout.aiButtonHeight;

export function getTabOffset(bottomInset = 0) {
  return Math.max(bottomInset, layout.tabBarBottomGap);
}

export function getTabScrollBottomPadding({ bottomInset = 0, hasAiButton = false } = {}) {
  const tabOffset = getTabOffset(bottomInset);
  const aiExtra = hasAiButton ? layout.aiButtonGap + layout.aiButtonHeight : 0;
  return tabOffset + layout.tabBarHeight + aiExtra + spacing.lg;
}
