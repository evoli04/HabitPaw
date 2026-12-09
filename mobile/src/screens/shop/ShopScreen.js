import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppBackground from '../../components/common/AppBackground';
import ErrorState from '../../components/common/ErrorState';
import LoadingScreen from '../../components/common/LoadingScreen';
import CatCharacter from '../../components/cat/CatCharacter';
import CoinIcon from '../../components/coins/CoinIcon';
import { useAppDialog } from '../../contexts/DialogContext';
import { useShop } from '../../contexts/ShopContext';
import { useAppTheme } from '../../hooks/useAppTheme';
import { feedback } from '../../services/feedback';
import { createStyles } from './ShopScreen.styles';

export default function ShopScreen() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const {
    ready,
    items,
    balance,
    equippedItem,
    isLoading,
    isRefetching,
    isError,
    error,
    refetch,
    purchaseItem,
    equipItem,
    unequipItem,
    isMutating,
  } = useShop();
  const { showDialog } = useAppDialog();
  const [busyItemId, setBusyItemId] = useState(null);

  const handleItemAction = async (item) => {
    if (!ready || isMutating || busyItemId) return;

    if (item.owned) {
      setBusyItemId(item.id);
      try {
        if (item.equipped) {
          await unequipItem();
        } else {
          await equipItem(item.id);
        }
      } catch (actionError) {
        showDialog({
          title: 'İşlem tamamlanamadı',
          message: actionError.message,
          tone: 'danger',
        });
      } finally {
        setBusyItemId(null);
      }
      return;
    }

    if (balance < item.price) {
      showDialog({
        title: 'Biraz daha coin lazım',
        message: `${item.name} için ${item.price - balance} coin daha kazanmalısın. Alışkanlıklarını tamamlayarak coin toplayabilirsin.`,
      });
      return;
    }

    showDialog({
      title: `${item.name} satın alınsın mı?`,
      message: `${item.price} coin harcanacak. Kalan bakiyen ${balance - item.price} coin olacak.`,
      actions: [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Satın al',
          onPress: async () => {
            setBusyItemId(item.id);
            try {
              await purchaseItem(item.id);
              feedback.purchaseSuccess();
              try {
                await equipItem(item.id);
                showDialog({
                  title: 'Paw çok yakışıklı oldu!',
                  message: `${item.name} satın alındı ve kuşanıldı.`,
                });
              } catch (equipError) {
                showDialog({
                  title: `${item.name} satın alındı`,
                  message: `Aksesuar envanterine eklendi ancak otomatik kuşanılamadı: ${equipError.message}`,
                });
              }
            } catch (purchaseError) {
              showDialog({
                title: 'Satın alma başarısız',
                message: purchaseError.message,
                tone: 'danger',
              });
            } finally {
              setBusyItemId(null);
            }
          },
        },
      ],
    });
  };

  if (isLoading) return <LoadingScreen message="Paw Mağazası hazırlanıyor…" />;

  return (
    <AppBackground>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={refetch}
              tintColor={colors.primary}
              colors={[colors.primary]}
              progressBackgroundColor={colors.surface}
            />
          }
        >
          {isError ? (
            <ErrorState message={error.message} onRetry={refetch} />
          ) : (
            <>
              <View style={styles.balanceCard}>
                <CoinIcon size={32} />
                <View>
                  <Text style={styles.balanceLabel}>Coin bakiyen</Text>
                  <Text style={styles.balance}>{balance}</Text>
                </View>
              </View>
              <View style={styles.hero}>
                <Text style={styles.heroTitle}>Paw’ın Gardırobu</Text>
                <Text style={styles.heroText}>Alışkanlıklarını tamamla, coin kazan ve Paw’ı süsle.</Text>
                <View style={styles.catStage}>
                  <CatCharacter mood="happy" size="small" />
                  {equippedItem?.image ? (
                    <Image
                      source={equippedItem.image}
                      resizeMode="contain"
                      style={[styles.equippedPreview, equippedItem.previewStyle]}
                    />
                  ) : null}
                </View>
                <Text style={styles.equippedLabel}>
                  {equippedItem ? `${equippedItem.name} kuşanıldı` : 'Henüz bir aksesuar kuşanılmadı'}
                </Text>
              </View>
              <Text style={styles.sectionTitle}>Aksesuarlar</Text>
              <View style={styles.grid}>
                {items.map((item) => {
                  const busy = busyItemId === item.id;
                  const actionLabel = item.equipped ? 'Çıkar' : item.owned ? 'Kuşan' : 'Satın al';
                  return (
                    <View key={item.id} style={[styles.itemCard, item.premium && styles.premiumCard]}>
                      {item.premium ? (
                        <Text maxFontSizeMultiplier={1.35} style={styles.premiumLabel}>
                          EN ÖZEL
                        </Text>
                      ) : null}
                      <View style={styles.itemVisual}>
                        {item.image ? (
                          <Image source={item.image} resizeMode="contain" style={styles.itemImage} />
                        ) : (
                          <Ionicons name="gift-outline" size={34} color={colors.primary} />
                        )}
                      </View>
                      <Text style={styles.itemName}>{item.name}</Text>
                      <Text style={styles.itemDescription}>{item.description}</Text>
                      {item.equipped ? (
                        <View style={[styles.statusBadge, styles.statusBadgeEquipped]}>
                          <Ionicons name="checkmark-circle" size={16} color={colors.successText} />
                          <Text
                            maxFontSizeMultiplier={1.35}
                            style={[styles.statusBadgeText, styles.statusBadgeTextEquipped]}
                          >
                            Kuşanıldı
                          </Text>
                        </View>
                      ) : item.owned ? (
                        <View style={[styles.statusBadge, styles.statusBadgeOwned]}>
                          <Ionicons name="bag-check-outline" size={16} color={colors.primary} />
                          <Text
                            maxFontSizeMultiplier={1.35}
                            style={[styles.statusBadgeText, styles.statusBadgeTextOwned]}
                          >
                            Sahipsin
                          </Text>
                        </View>
                      ) : (
                        <View style={styles.priceRow}>
                          <CoinIcon size={22} />
                          <Text style={styles.price}>{item.price}</Text>
                        </View>
                      )}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${item.name} ${actionLabel}`}
                        disabled={isMutating || Boolean(busyItemId)}
                        onPress={() => handleItemAction(item)}
                        style={({ pressed }) => [
                          styles.action,
                          item.owned && styles.actionOwned,
                          item.equipped && styles.actionEquipped,
                          (pressed || busy) && styles.actionPressed,
                        ]}
                      >
                        {busy ? (
                          <ActivityIndicator
                            size="small"
                            color={
                              item.equipped
                                ? colors.textPrimary
                                : item.owned
                                  ? colors.primary
                                  : colors.onPrimary
                            }
                          />
                        ) : (
                          <Text
                            maxFontSizeMultiplier={1.35}
                            style={[
                              styles.actionText,
                              item.owned && styles.actionOwnedText,
                              item.equipped && styles.actionEquippedText,
                            ]}
                          >
                            {actionLabel}
                          </Text>
                        )}
                      </Pressable>
                    </View>
                  );
                })}
              </View>
              <Text style={styles.footnote}>
                Aksesuarlar satın alındıktan sonra dilediğin zaman çıkarılıp yeniden kuşanılabilir.
              </Text>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </AppBackground>
  );
}
