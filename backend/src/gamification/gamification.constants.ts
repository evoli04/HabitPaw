/** Most streak freezes one account can carry (also a CHECK constraint on profiles). */
export const STREAK_FREEZE_MAX = 2;

/** Coins one streak freeze costs. Mirrored by the `streak_freeze` shop catalog entry. */
export const STREAK_FREEZE_PRICE = 200;

/** Catalog id of the consumable freeze in the shop. */
export const STREAK_FREEZE_ITEM_ID = 'streak_freeze';

/** Interactive-transaction limits for the completion path (several round trips). */
export const GAMIFICATION_TX_OPTIONS = { maxWait: 5_000, timeout: 15_000 };
