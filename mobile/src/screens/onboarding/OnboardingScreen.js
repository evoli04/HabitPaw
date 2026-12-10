import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Image,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import CatCharacter from '../../components/cat/CatCharacter';
import AppBackground from '../../components/common/AppBackground';
import AppButton from '../../components/common/AppButton';
import CoinIcon from '../../components/coins/CoinIcon';
import AppInput from '../../components/common/AppInput';
import FirstHabitPicker from '../../components/habits/FirstHabitPicker';
import { FIRST_HABIT_MAX_LENGTH, PENDING_FIRST_HABIT_KEY } from '../../constants/habits';
import { ROUTES } from '../../constants/routes';
import { ONBOARDING_COMPLETED_KEY, useOnboarding } from '../../contexts/OnboardingContext';
import { useAppTheme } from '../../hooks/useAppTheme';
import { createStyles } from './OnboardingScreen.styles';

export { ONBOARDING_COMPLETED_KEY };

const MOODS = [
  { label: 'Üzgün', image: require('../../../assets/cats/sadcat.png') },
  { label: 'Uykulu', image: require('../../../assets/cats/sleepingcat.png') },
  { label: 'Sakin', image: require('../../../assets/cats/cat.png') },
  { label: 'Mutlu', image: require('../../../assets/cats/happycat.png') },
  { label: 'Kutlama', image: require('../../../assets/cats/celebratingcat.png') },
];

const ACCESSORIES = [
  { label: 'Papyon', image: require('../../../assets/shopping/tie.png') },
  { label: 'Madalya', image: require('../../../assets/shopping/medal.png') },
  { label: 'Parti Şapkası', image: require('../../../assets/shopping/partyhat.png') },
  { label: 'Altın Kolye', image: require('../../../assets/shopping/gold.png') },
];

export default function OnboardingScreen({ navigation }) {
  const { completeOnboarding } = useOnboarding();
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { width } = useWindowDimensions();
  const pagerRef = useRef(null);
  const completingRef = useRef(false);
  const [page, setPage] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [requestingPermission, setRequestingPermission] = useState(false);
  const [permissionMessage, setPermissionMessage] = useState('');
  const [firstHabit, setFirstHabit] = useState('');

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => undefined);

    const subscription = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      setReduceMotion(Boolean(enabled));
    });

    return () => {
      mounted = false;
      subscription?.remove?.();
    };
  }, []);

  const finishOnboarding = async ({ saveFirstHabit = false } = {}) => {
    if (completingRef.current) return;
    completingRef.current = true;
    const title = firstHabit.trim();
    if (saveFirstHabit && title.length >= 1 && title.length <= FIRST_HABIT_MAX_LENGTH) {
      await AsyncStorage.setItem(
        PENDING_FIRST_HABIT_KEY,
        JSON.stringify({ title, frequency: 'daily' }),
      ).catch(() => undefined);
    }
    await completeOnboarding();
    navigation.replace(ROUTES.WELCOME);
  };

  const goToPage = (nextPage) => {
    const clamped = Math.max(0, Math.min(3, nextPage));
    setPage(clamped);
    pagerRef.current?.scrollTo({ x: clamped * width, animated: !reduceMotion });
  };

  const handleRequestNotifications = async () => {
    if (requestingPermission) return;
    setRequestingPermission(true);
    setPermissionMessage('');
    try {
      const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
      if (isExpoGo) {
        setPermissionMessage(
          'Bildirim izinleri uygulama derlemesinde etkinleştirilir; şimdilik devam edebilirsin.',
        );
        return;
      }
      const Notifications = require('expo-notifications');
      const current = await Notifications.getPermissionsAsync();
      if (current.status === 'granted') {
        setPermissionMessage('Harika! Hatırlatma izni zaten açık.');
        return;
      }
      const requested = await Notifications.requestPermissionsAsync();
      setPermissionMessage(
        requested.status === 'granted'
          ? 'Hatırlatmalara izin verildi!'
          : 'İzin verilmedi — dilediğin zaman telefon ayarlarından açabilirsin.',
      );
    } catch {
      setPermissionMessage('Bildirim ayarı şimdilik atlandı; istediğin zaman açabilirsin.');
    } finally {
      setRequestingPermission(false);
    }
  };

  const handleMomentumEnd = (event) => {
    if (!width) return;
    const nextIndex = Math.round(event.nativeEvent.contentOffset.x / width);
    if (nextIndex >= 0 && nextIndex <= 3) {
      setPage(nextIndex);
    }
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tanıtımı atla"
            onPress={() => finishOnboarding()}
            style={({ pressed }) => [styles.skipButton, pressed && { opacity: 0.7 }]}
          >
            <Text style={styles.skipText}>Atla</Text>
          </Pressable>
        </View>

        <ScrollView
          ref={pagerRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={handleMomentumEnd}
          scrollEventThrottle={16}
          accessibilityLabel="HabitPaw tanıtım sayfaları"
          style={styles.pager}
        >
          {/* Sayfa 1: Paw ve ruh halleri */}
          <ScrollView
            style={[styles.page, { width }]}
            contentContainerStyle={styles.pageContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.visualWrap}>
              <CatCharacter mood="happy" animated={!reduceMotion} />
            </View>
            <View style={styles.copy}>
              <Text style={styles.title}>Paw ile rutinlerini kur</Text>
              <Text style={styles.description}>
                Günlük alışkanlıklarını tamamladıkça Paw seninle birlikte neşelenir, ruh hali adım adım canlanır.
              </Text>
            </View>
            <View
              accessibilityLabel="Paw ruh halleri: Üzgün, Uykulu, Sakin, Mutlu, Kutlama"
              style={styles.moodStrip}
            >
              {MOODS.map((item) => (
                <View key={item.label} style={styles.moodPill}>
                  <Image
                    source={item.image}
                    resizeMode="contain"
                    accessibilityRole="image"
                    accessibilityLabel={`Paw ${item.label} hali`}
                    style={styles.moodImg}
                  />
                  <Text maxFontSizeMultiplier={1.35} style={styles.moodLabel}>
                    {item.label}
                  </Text>
                </View>
              ))}
            </View>
          </ScrollView>

          {/* Sayfa 2: Tamamla -> Coin -> Mağaza */}
          <ScrollView
            style={[styles.page, { width }]}
            contentContainerStyle={styles.pageContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.flowCard}>
              <View style={styles.flowRow}>
                <View style={styles.flowStep}>
                  <View style={styles.flowIconWrap}>
                    <Ionicons name="checkmark-circle-outline" size={26} color={colors.primary} />
                  </View>
                  <Text style={styles.flowStepLabel}>Her gün tamamla</Text>
                </View>
                <Ionicons name="arrow-forward" size={18} color={colors.textSecondary} />
                <View style={styles.flowStep}>
                  <View style={styles.flowIconWrap}>
                    <CoinIcon size={28} />
                  </View>
                  <Text style={styles.flowStepLabel}>Coin kazan</Text>
                </View>
                <Ionicons name="arrow-forward" size={18} color={colors.textSecondary} />
                <View style={styles.flowStep}>
                  <View style={styles.flowIconWrap}>
                    <Ionicons name="shirt-outline" size={24} color={colors.primary} />
                  </View>
                  <Text style={styles.flowStepLabel}>Paw&apos;ı süsle</Text>
                </View>
              </View>
              <View
                accessibilityLabel="Mağaza aksesuarları: Papyon, Madalya, Parti Şapkası, Altın Kolye"
                style={styles.shopRow}
              >
                {ACCESSORIES.map((item) => (
                  <View key={item.label} style={styles.shopThumb}>
                    <Image
                      source={item.image}
                      resizeMode="contain"
                      accessibilityRole="image"
                      accessibilityLabel={item.label}
                      style={styles.shopImg}
                    />
                    <Text maxFontSizeMultiplier={1.35} style={styles.shopLabel}>
                      {item.label}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
            <View style={styles.copy}>
              <Text style={styles.title}>Emeklerin ödüllensin</Text>
              <Text style={styles.description}>
                Tamamladığın her alışkanlık sana coin kazandırır. Kazandığın coinlerle Paw Mağazası&apos;ndan aksesuarlar aç.
              </Text>
            </View>
          </ScrollView>

          {/* Sayfa 3: YZ önerileri + Gizlilik + Bildirim izni */}
          <ScrollView
            style={[styles.page, { width }]}
            contentContainerStyle={styles.pageContent}
            showsVerticalScrollIndicator={false}
          >
            <Image
              source={require('../../../assets/cats/yandancat.png')}
              resizeMode="contain"
              accessibilityRole="image"
              accessibilityLabel="Meraklı HabitPaw kedisi"
              style={styles.peekCat}
            />
            <View style={styles.copy}>
              <Text style={styles.title}>Akıllı öneriler ve gizlilik</Text>
              <Text style={styles.description}>
                Hedeflerine göre yapay zeka alışkanlık önerileri al. İstersen kendi API anahtarını ekle; anahtarın yalnızca cihazında saklanır.
              </Text>
            </View>
            <View style={styles.privacyCard}>
              <Ionicons name="shield-checkmark-outline" size={22} color={colors.primary} />
              <Text style={styles.privacyText}>
                BYOK API anahtarın sunucumuzda depolanmaz; cihazının güvenli deposunda tutulur.
              </Text>
            </View>
            <View style={styles.permissionArea}>
              <AppButton
                title="Hatırlatmalara izin ver"
                variant="outline"
                icon="notifications-outline"
                loading={requestingPermission}
                accessibilityLabel="Alışkanlık hatırlatmaları için bildirim izni ver"
                onPress={handleRequestNotifications}
              />
              {permissionMessage ? (
                <Text accessibilityRole="text" accessibilityLiveRegion="polite" style={styles.permissionNote}>
                  {permissionMessage}
                </Text>
              ) : null}
            </View>
          </ScrollView>

          {/* Sayfa 4: İlk alışkanlık */}
          <ScrollView
            style={[styles.page, { width }]}
            contentContainerStyle={styles.pageContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.copy}>
              <Text style={styles.title}>İlk alışkanlığını seç</Text>
              <Text style={styles.description}>
                Paw ile ilk adımı at. Bir öneri seç ya da kendi alışkanlığını yaz; hesabını oluşturunca otomatik eklenir.
              </Text>
            </View>
            <FirstHabitPicker selected={firstHabit} onSelect={setFirstHabit} />
            <View style={styles.permissionArea}>
              <AppInput
                label="Ya da kendin yaz"
                placeholder="Örn. Sabah meditasyonu"
                value={firstHabit}
                onChangeText={setFirstHabit}
                maxLength={FIRST_HABIT_MAX_LENGTH}
                accessibilityLabel="İlk alışkanlık adı"
                returnKeyType="done"
              />
            </View>
          </ScrollView>
        </ScrollView>

        <View style={styles.footer}>
          <View
            accessibilityRole="adjustable"
            accessibilityLabel={`Sayfa ${page + 1} / 4`}
            style={styles.dots}
          >
            {[0, 1, 2, 3].map((index) => (
              <Pressable
                key={index}
                accessibilityRole="button"
                accessibilityLabel={`${index + 1}. tanıtım sayfasına git`}
                accessibilityState={{ selected: page === index }}
                onPress={() => goToPage(index)}
                style={styles.dotTouch}
              >
                <View style={[styles.dot, page === index && styles.dotActive]} />
              </Pressable>
            ))}
          </View>
          {page < 3 ? (
            <AppButton
              title="İleri"
              icon="arrow-forward-outline"
              onPress={() => goToPage(page + 1)}
            />
          ) : (
            <AppButton
              title="Başlayalım"
              onPress={() => finishOnboarding({ saveFirstHabit: true })}
            />
          )}
        </View>
      </SafeAreaView>
    </AppBackground>
  );
}
