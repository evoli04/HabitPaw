import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo } from 'react';
import { mergeShopItemWithAssets } from '../constants/shopItems';
import { getShopItems, purchaseShopItem, setEquippedShopItem } from '../services/shopService';

const LEGACY_SHOP_PREFIXES = ['habitpaw_shop_owned_items', 'habitpaw_shop_equipped_item'];
let legacyShopCleaned = false;

const ShopContext = createContext(null);

export function ShopProvider({ children, userId }) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (legacyShopCleaned) return;
    legacyShopCleaned = true;
    AsyncStorage.getAllKeys()
      .then((keys) => {
        const legacyKeys = keys.filter((key) =>
          LEGACY_SHOP_PREFIXES.some((prefix) => key.startsWith(prefix)),
        );
        if (legacyKeys.length > 0) {
          return AsyncStorage.multiRemove(legacyKeys);
        }
        return undefined;
      })
      .catch(() => undefined);
  }, []);

  const shopQuery = useQuery({
    queryKey: ['shop', userId],
    queryFn: getShopItems,
    enabled: Boolean(userId),
  });

  const syncShopPayload = useCallback(
    (data) => {
      queryClient.setQueryData(['shop', userId], data);
      if (typeof data?.balance === 'number') {
        queryClient.setQueryData(['coins', userId], (prev) =>
          prev ? { ...prev, balance: data.balance } : prev,
        );
      }
      queryClient.invalidateQueries({ queryKey: ['coins'] });
      // A purchase can earn a badge (first_purchase) and a freeze changes the streak card.
      queryClient.invalidateQueries({ queryKey: ['streak'] });
      queryClient.invalidateQueries({ queryKey: ['badges'] });
    },
    [queryClient, userId],
  );

  const purchaseMutation = useMutation({
    mutationFn: (itemId) => purchaseShopItem(itemId),
    onSuccess: syncShopPayload,
  });

  const equipMutation = useMutation({
    mutationFn: (itemId) => setEquippedShopItem(itemId),
    onSuccess: syncShopPayload,
  });

  const items = useMemo(
    () => (Array.isArray(shopQuery.data?.items) ? shopQuery.data.items.map(mergeShopItemWithAssets) : []),
    [shopQuery.data?.items],
  );

  const accessoryItems = useMemo(() => items.filter((item) => !item.consumable), [items]);
  const powerUpItems = useMemo(() => items.filter((item) => item.consumable), [items]);
  const streakFreezes = shopQuery.data?.streakFreezes ?? null;

  const ownedItemIds = useMemo(
    () => items.filter((item) => item.owned && !item.consumable).map((item) => item.id),
    [items],
  );

  const equippedItem = useMemo(
    () => items.find((item) => item.equipped && !item.consumable) ?? null,
    [items],
  );

  const equippedItemId = equippedItem?.id ?? null;
  const balance = shopQuery.data?.balance ?? 0;
  const ready = !shopQuery.isLoading && !shopQuery.isError && Boolean(shopQuery.data);

  const purchaseItem = useCallback(
    (itemId) => purchaseMutation.mutateAsync(itemId),
    [purchaseMutation],
  );

  const equipItem = useCallback(
    (itemId) => equipMutation.mutateAsync(itemId),
    [equipMutation],
  );

  const unequipItem = useCallback(
    () => equipMutation.mutateAsync(null),
    [equipMutation],
  );

  const value = useMemo(
    () => ({
      ready,
      items,
      accessoryItems,
      powerUpItems,
      streakFreezes,
      balance,
      ownedItemIds,
      equippedItem,
      equippedItemId,
      isLoading: shopQuery.isLoading,
      isRefetching: shopQuery.isRefetching,
      isError: shopQuery.isError,
      error: shopQuery.error,
      refetch: shopQuery.refetch,
      purchaseItem,
      equipItem,
      unequipItem,
      isMutating: purchaseMutation.isPending || equipMutation.isPending,
    }),
    [
      accessoryItems,
      powerUpItems,
      streakFreezes,
      balance,
      equipItem,
      equipMutation.isPending,
      equippedItem,
      equippedItemId,
      items,
      ownedItemIds,
      purchaseItem,
      purchaseMutation.isPending,
      ready,
      shopQuery.error,
      shopQuery.isError,
      shopQuery.isLoading,
      shopQuery.isRefetching,
      shopQuery.refetch,
      unequipItem,
    ],
  );

  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

export function useShop() {
  const value = useContext(ShopContext);
  if (!value) throw new Error('useShop, ShopProvider içinde kullanılmalıdır.');
  return value;
}

export function useOptionalShop() {
  return useContext(ShopContext);
}
