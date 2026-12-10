import { useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { Pressable, ScrollView, Switch, Text, View } from 'react-native';
import CatCharacter from '../../components/cat/CatCharacter';
import CoinIcon from '../../components/coins/CoinIcon';
import AppBackground from '../../components/common/AppBackground';
import AppButton from '../../components/common/AppButton';
import ScreenTopBar from '../../components/common/ScreenTopBar';
import BadgesGrid from '../../components/gamification/BadgesGrid';
import { PRIVACY_URL, TERMS_URL, openExternalUrl } from '../../constants/legal';
import { ROUTES } from '../../constants/routes';
import { useCoins } from '../../contexts/CoinContext';
import { useAppDialog } from '../../contexts/DialogContext';
import { useFeedback } from '../../contexts/FeedbackContext';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useAuth } from '../../hooks/useAuth';
import { useTabScrollPadding } from '../../hooks/useTabScrollPadding';
import { useStreak } from '../../contexts/GamificationContext';
import {
  getStreakReminderEnabled,
  setStreakReminderEnabled,
  syncStreakRiskReminder,
} from '../../services/notificationService';
import { getProfile } from '../../services/profileService';
import { getDisplayName } from '../../utils/displayName';
import { createStyles } from './ProfileScreen.styles';

const THEME_OPTIONS = [
  { value: 'system', label: 'Sistem' },
  { value: 'light', label: 'Açık' },
  { value: 'dark', label: 'Koyu' },
];

const ACCOUNT_ITEMS = [
  { route: ROUTES.EDIT_PROFILE, label: 'Profili düzenle', icon: 'person-outline' },
  { route: ROUTES.CHANGE_PASSWORD, label: 'Şifre değiştir', icon: 'lock-closed-outline' },
  { route: ROUTES.EXPORT_DATA, label: 'Verilerimi indir', icon: 'download-outline' },
  { route: ROUTES.DELETE_ACCOUNT, label: 'Hesabı sil', icon: 'trash-outline', danger: true },
];

const LEGAL_ITEMS = [
  { url: PRIVACY_URL, label: 'Gizlilik Politikası', icon: 'shield-checkmark-outline' },
  { url: TERMS_URL, label: 'Kullanım Koşulları', icon: 'document-text-outline' },
];

export default function ProfileScreen({ navigation }) {
  const { showDialog } = useAppDialog();
  const { user, signOut } = useAuth();
  const { colors, preference, setThemePreference } = useAppTheme();
  const { soundEnabled, hapticsEnabled, setSoundEnabled, setHapticsEnabled, feedback } = useFeedback();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { scrollBottomPadding } = useTabScrollPadding({ hasAiButton: false });
  const [loading, setLoading] = useState(false);
  const logoutRef = useRef(false);
  const { streak } = useStreak();
  const [streakReminder, setStreakReminder] = useState(true);
  useEffect(() => {
    getStreakReminderEnabled().then(setStreakReminder).catch(() => undefined);
  }, []);
  const toggleStreakReminder = async (value) => {
    setStreakReminder(value);
    await setStreakReminderEnabled(value);
    syncStreakRiskReminder(streak).catch(() => undefined);
  };
  const profileQuery = useQuery({ queryKey: ['profile'], queryFn: getProfile });
  const profile = profileQuery.data ?? user;
  const displayName = getDisplayName(user, profileQuery.data);
  const displayEmail = profile?.email || user?.email || 'E-posta bulunamadı';
  const joinedAt = profile?.createdAt
    ? new Intl.DateTimeFormat('tr-TR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date(profile.createdAt))
    : null;
  const { balance } = useCoins();
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  const performLogout = async () => {
    if (logoutRef.current) return;
    logoutRef.current = true;
    setLoading(true);
    try {
      await signOut();
    } catch (error) {
      showDialog({ title: 'Çıkış yapılamadı', message: error.message, tone: 'danger' });
    } finally {
      logoutRef.current = false;
      setLoading(false);
    }
  };

  const confirmLogout = () => {
    if (logoutRef.current || loading) return;
    showDialog({
      title: 'Çıkış yapılsın mı?',
      message: 'Oturumun bu cihazdan kapatılacak ve zamanlanmış hatırlatmalar durdurulacak.',
      actions: [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Çıkış yap', style: 'destructive', onPress: performLogout },
      ],
    });
  };

  const handleOpenLegal = (url) => {
    openExternalUrl(url, (message) =>
      showDialog({ title: 'Bağlantı açılamadı', message, tone: 'danger' }),
    );
  };

  return (
    <AppBackground>
      <ScreenTopBar />
      <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: scrollBottomPadding }]}>
          <View style={styles.hero}>
            <CatCharacter mood="happy" size="small" />
            <Text style={styles.name}>{displayName}</Text>
            <Text style={styles.email}>{displayEmail}</Text>
          </View>
          <View style={styles.info}>
            <Text style={styles.infoTitle}>Profil bilgileri</Text>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Ad soyad</Text>
              <Text style={styles.infoValue}>{displayName}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>E-posta</Text>
              <Text style={styles.infoValue}>{displayEmail}</Text>
            </View>
            {joinedAt ? (
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Katılım tarihi</Text>
                <Text style={styles.infoValue}>{joinedAt}</Text>
              </View>
            ) : null}
          </View>
          <BadgesGrid />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Paw mağazasını aç"
            onPress={() => navigation.navigate(ROUTES.SHOP)}
            style={({ pressed }) => [styles.shopCard, pressed && { opacity: 0.78 }]}
          >
            <View style={styles.shopIcon}><Ionicons name="shirt-outline" size={28} color={colors.primary} /></View>
            <View style={styles.shopCopy}>
              <Text style={styles.shopTitle}>Paw Mağazası</Text>
              <Text style={styles.shopText}>Coinlerinle kedine aksesuar al.</Text>
            </View>
            <View style={styles.shopBalance}><CoinIcon size={24} /><Text style={styles.shopBalanceText}>{balance}</Text></View>
            <Ionicons name="chevron-forward" size={22} color={colors.textSecondary} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Yapay Zeka Ayarlarını aç"
            onPress={() => navigation.navigate(ROUTES.AI_SETTINGS)}
            style={({ pressed }) => [styles.aiCard, pressed && { opacity: 0.78 }]}
          >
            <View style={styles.shopIcon}><Ionicons name="sparkles-outline" size={26} color={colors.primary} /></View>
            <View style={styles.shopCopy}>
              <Text style={styles.shopTitle}>Yapay Zeka Ayarları</Text>
              <Text style={styles.shopText}>Sağlayıcı, model ve API anahtarını yönet.</Text>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.textSecondary} />
          </Pressable>
          <View style={styles.info}>
            <Text style={styles.infoTitle}>Tema</Text>
            <Text style={styles.infoText}>Uygulamanın görünümünü seç.</Text>
            <View accessibilityRole="radiogroup" style={styles.themeOptions}>
              {THEME_OPTIONS.map((option) => {
                const selected = preference === option.value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="radio"
                    accessibilityLabel={`${option.label} tema`}
                    accessibilityState={{ selected, checked: selected }}
                    onPress={() => {
                      if (option.value !== preference) {
                        feedback.selection();
                        setThemePreference(option.value);
                      }
                    }}
                    style={({ pressed }) => [
                      styles.themeOption,
                      selected && styles.themeOptionSelected,
                      pressed && { opacity: 0.78 },
                    ]}
                  >
                    <View style={[styles.radio, selected && styles.radioSelected]}>
                      {selected ? <View style={styles.radioDot} /> : null}
                    </View>
                    <Text
                      maxFontSizeMultiplier={1.35}
                      style={[styles.themeOptionText, selected && styles.themeOptionTextSelected]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.menuDivider} />
            <View style={styles.switchRow}>
              <View style={styles.switchCopy}>
                <Text style={styles.switchLabel}>Ses efektleri</Text>
                <Text style={styles.switchHint}>Tamamlama, ödül ve kutlama sesleri</Text>
              </View>
              <Switch
                accessibilityRole="switch"
                accessibilityLabel="Ses efektleri"
                accessibilityState={{ checked: soundEnabled }}
                value={soundEnabled}
                onValueChange={setSoundEnabled}
                trackColor={{ false: colors.disabled, true: colors.primary }}
                thumbColor={colors.white}
                ios_backgroundColor={colors.disabled}
              />
            </View>
            <View style={styles.menuDivider} />
            <View style={styles.switchRow}>
              <View style={styles.switchCopy}>
                <Text style={styles.switchLabel}>Titreşim</Text>
                <Text style={styles.switchHint}>Dokunsal geri bildirim</Text>
              </View>
              <Switch
                accessibilityRole="switch"
                accessibilityLabel="Titreşim"
                accessibilityState={{ checked: hapticsEnabled }}
                value={hapticsEnabled}
                onValueChange={setHapticsEnabled}
                trackColor={{ false: colors.disabled, true: colors.primary }}
                thumbColor={colors.white}
                ios_backgroundColor={colors.disabled}
              />
            </View>
            <View style={styles.menuDivider} />
            <View style={styles.switchRow}>
              <View style={styles.switchCopy}>
                <Text style={styles.switchLabel}>Seri hatırlatması</Text>
                <Text style={styles.switchHint}>Akşam 20:30'da serin risk altındaysa Paw haber verir</Text>
              </View>
              <Switch
                accessibilityRole="switch"
                accessibilityLabel="Seri hatırlatması"
                accessibilityState={{ checked: streakReminder }}
                value={streakReminder}
                onValueChange={toggleStreakReminder}
                trackColor={{ false: colors.disabled, true: colors.primary }}
                thumbColor={colors.white}
                ios_backgroundColor={colors.disabled}
              />
            </View>
          </View>
          <View style={styles.menuCard}>
            <Text style={styles.menuHeader}>Hesap</Text>
            {ACCOUNT_ITEMS.map((item, index) => (
              <View key={item.route}>
                {index > 0 ? <View style={styles.menuDivider} /> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  onPress={() => navigation.navigate(item.route)}
                  style={({ pressed }) => [styles.menuRow, pressed && { opacity: 0.7 }]}
                >
                  <View style={[styles.menuIcon, item.danger && styles.menuIconDanger]}>
                    <Ionicons
                      name={item.icon}
                      size={20}
                      color={item.danger ? colors.danger : colors.primary}
                    />
                  </View>
                  <Text style={[styles.menuLabel, item.danger && styles.menuLabelDanger]}>
                    {item.label}
                  </Text>
                  <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
                </Pressable>
              </View>
            ))}
          </View>
          <View style={styles.menuCard}>
            <Text style={styles.menuHeader}>Yasal</Text>
            {LEGAL_ITEMS.map((item, index) => (
              <View key={item.url}>
                {index > 0 ? <View style={styles.menuDivider} /> : null}
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={item.label}
                  onPress={() => handleOpenLegal(item.url)}
                  style={({ pressed }) => [styles.menuRow, pressed && { opacity: 0.7 }]}
                >
                  <View style={styles.menuIcon}>
                    <Ionicons name={item.icon} size={20} color={colors.primary} />
                  </View>
                  <Text style={styles.menuLabel}>{item.label}</Text>
                  <Ionicons name="open-outline" size={18} color={colors.textSecondary} />
                </Pressable>
              </View>
            ))}
          </View>
          <AppButton title="Çıkış yap" variant="danger" loading={loading} disabled={loading} onPress={confirmLogout} />
          <Text style={styles.versionText}>HabitPaw Sürüm {appVersion}</Text>
      </ScrollView>
    </AppBackground>
  );
}
