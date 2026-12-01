import { layout, spacing } from '../../theme/spacing';

export const AI_BUBBLE_BOTTOM_OFFSET = 88;
export const AI_BUBBLE_HEIGHT = 62;

export function getTabOffset(bottomInset = 0) {
  return Math.max(bottomInset, 14);
}

/**
 * ScrollView content bottom padding when the enclosing screen container
 * already stops at `getTabOffset(bottomInset)` from the screen bottom.
 */
export function getTabScrollBottomPadding() {
  const bubbleTopAboveTabOffset = AI_BUBBLE_BOTTOM_OFFSET + AI_BUBBLE_HEIGHT;
  return Math.max(layout.tabBarHeight + spacing.lg, bubbleTopAboveTabOffset + spacing.lg);
}
