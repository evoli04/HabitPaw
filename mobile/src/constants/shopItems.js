export const SHOP_ITEM_ASSETS = {
  bow: {
    image: require('../../assets/shopping/tie.png'),
    previewStyle: { width: 54, height: 36, left: 21, top: 52 },
  },
  medal: {
    image: require('../../assets/shopping/medal.png'),
    previewStyle: { width: 50, height: 36, left: 23, top: 53 },
  },
  party_hat: {
    image: require('../../assets/shopping/partyhat.png'),
    previewStyle: { width: 48, height: 42, left: 24, top: -3 },
  },
  gold_necklace: {
    image: require('../../assets/shopping/gold.png'),
    previewStyle: { width: 60, height: 60, left: 18, top: 39 },
  },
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
    previewStyle: assets.previewStyle ?? null,
  };
}
