import {
  STREAK_FREEZE_ITEM_ID,
  STREAK_FREEZE_MAX,
  STREAK_FREEZE_PRICE,
} from '../gamification/gamification.constants';

export interface ShopCatalogItem {
  id: string;
  name: string;
  description: string;
  price: number;
  /** Purely a UI badge ("EN ÖZEL"); it does not gate the purchase. */
  premium: boolean;
  /**
   * Stocked item that is used up (streak freeze) instead of owned once. It has
   * no `UserShopItem` row; the stock lives on the profile.
   */
  consumable?: boolean;
  /** Most units one account can hold, for consumables. */
  maxQuantity?: number;
}

/**
 * Mirrors `mobile/src/constants/shopItems.js` minus the artwork: `image` and
 * `previewStyle` stay in the app bundle and are matched up by `id`.
 *
 * Prices live here rather than in the database because adding an item requires
 * shipping its image with the app anyway — a table would only buy price edits
 * without a deploy, at the cost of a seed migration. What matters is that the
 * price is *server-side*: the client must never be the authority on cost.
 */
export const SHOP_CATALOG: ShopCatalogItem[] = [
  {
    id: 'bow',
    name: 'Papyon',
    description: 'Paw için sevimli ve şık bir papyon.',
    price: 60,
    premium: false,
  },
  {
    id: 'medal',
    name: 'Madalya',
    description: 'Tamamlanan alışkanlıkların gurur madalyası.',
    price: 120,
    premium: false,
  },
  {
    id: 'party_hat',
    name: 'Parti şapkası',
    description: 'Kutlama günlerinde Paw’ın neşesine neşe katar.',
    price: 180,
    premium: false,
  },
  {
    id: 'gold_necklace',
    name: 'Altın kolye',
    description: 'Mağazanın en değerli ve en özel aksesuarı.',
    price: 300,
    premium: true,
  },
  {
    id: STREAK_FREEZE_ITEM_ID,
    name: 'Seri dondurma',
    description: 'Bir günü kaçırırsan serini otomatik korur.',
    price: STREAK_FREEZE_PRICE,
    premium: false,
    consumable: true,
    maxQuantity: STREAK_FREEZE_MAX,
  },
];

export function findCatalogItem(id: string): ShopCatalogItem | undefined {
  return SHOP_CATALOG.find((item) => item.id === id);
}
