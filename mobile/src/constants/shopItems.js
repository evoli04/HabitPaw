import { catManifest } from '../assets/catManifest';

// Shop card icons are the 256 px 3D renders exported by art/cat3d/export_to_mobile.py (catManifest.icons).
export const SHOP_ITEM_ASSETS = {
  bow: { image: catManifest.icons.bow },
  medal: { image: catManifest.icons.medal },
  party_hat: { image: catManifest.icons.party_hat },
  gold_necklace: { image: catManifest.icons.gold_necklace },
};

export const SHOP_ITEMS = [
  {
    id: 'bow',
    name: 'Papyon',
    description: 'Paw için sevimli ve şık bir papyon.',
    price: 60,
    ...SHOP_ITEM_ASSETS.bow,
  },
  {
    id: 'medal',
    name: 'Madalya',
    description: 'Tamamlanan alışkanlıkların gurur madalyası.',
    price: 120,
    ...SHOP_ITEM_ASSETS.medal,
  },
  {
    id: 'party_hat',
    name: 'Parti şapkası',
    description: 'Kutlama günlerinde Paw’ın neşesine neşe katar.',
    price: 180,
    ...SHOP_ITEM_ASSETS.party_hat,
  },
  {
    id: 'gold_necklace',
    name: 'Altın kolye',
    description: 'Mağazanın en değerli ve en özel aksesuarı.',
    price: 300,
    ...SHOP_ITEM_ASSETS.gold_necklace,
    premium: true,
  },
];

export function mergeShopItemWithAssets(item) {
  const assets = SHOP_ITEM_ASSETS[item?.id] ?? {};
  return {
    ...item,
    image: assets.image ?? null,
  };
}
