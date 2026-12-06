import { useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { ScrollView, Share, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppBackground from '../../components/common/AppBackground';
import AppButton from '../../components/common/AppButton';
import { useAppDialog } from '../../contexts/DialogContext';
import { useAppTheme } from '../../hooks/useAppTheme';
import { exportData } from '../../services/accountService';
import { createStyles } from './AccountScreen.styles';

const INCLUDED_FIELDS = [
  'Profil bilgilerin',
  'Alışkanlıkların ve tamamlama geçmişin',
  'Coin işlemlerin ve mağaza satın almaların',
  'Yapay zeka öneri geçmişin',
];

async function shareExportJson(jsonContent, fileName) {
  try {
    const file = new File(Paths.cache, fileName);
    file.create({ overwrite: true });
    await file.write(jsonContent);

    const canShareFile = await Sharing.isAvailableAsync();
    if (canShareFile) {
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/json',
        dialogTitle: 'HabitPaw verilerini paylaş',
        UTI: 'public.json',
      });
      return 'file';
    }
  } catch {
    // Fall back to React Native Share sheet if file sharing is unavailable.
  }

  await Share.share({
    message: jsonContent,
    title: fileName,
  });
  return 'text';
}

export default function ExportDataScreen() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showDialog } = useAppDialog();
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [lastExport, setLastExport] = useState(null);

  const handleExport = async () => {
    setErrorMessage('');
    setLoading(true);
    try {
      const payload = await exportData();
      const jsonContent = JSON.stringify(payload, null, 2);
      const dateStamp = new Date().toISOString().slice(0, 10);
      const fileName = `habitpaw-verilerim-${dateStamp}.json`;

      await shareExportJson(jsonContent, fileName);

      setLastExport({
        exportedAt: payload?.exportedAt ?? new Date().toISOString(),
        habits: Array.isArray(payload?.habits) ? payload.habits.length : 0,
        completions: Array.isArray(payload?.completions) ? payload.completions.length : 0,
        coinTransactions: Array.isArray(payload?.coinTransactions) ? payload.coinTransactions.length : 0,
        purchases: Array.isArray(payload?.purchases) ? payload.purchases.length : 0,
        aiRecommendations: Array.isArray(payload?.aiRecommendations) ? payload.aiRecommendations.length : 0,
      });
    } catch (error) {
      const message = error?.message || 'Verilerin dışa aktarılırken bir sorun oluştu.';
      setErrorMessage(message);
      showDialog({ title: 'Dışa aktarma başarısız', message, tone: 'danger' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.infoCard}>
            <Ionicons name="download-outline" size={22} color={colors.primary} />
            <View style={styles.infoCopy}>
              <Text style={styles.infoTitle}>Kişisel veri dışa aktarımı</Text>
              <Text style={styles.infoText}>
                Tüm hesap verilerini JSON dosyası olarak indirebilir veya paylaşabilirsin. Parola özeti ve oturum anahtarları güvenlik nedeniyle dışarıda bırakılır.
              </Text>
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Pakete dahil veriler</Text>
            <View style={styles.list}>
              {INCLUDED_FIELDS.map((item) => (
                <View key={item} style={styles.listItem}>
                  <Ionicons name="checkmark-circle-outline" size={18} color={colors.primary} />
                  <Text style={styles.listText}>{item}</Text>
                </View>
              ))}
            </View>

            {errorMessage ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {errorMessage}
              </Text>
            ) : null}

            <AppButton
              title="Verilerimi indir ve paylaş"
              icon="share-outline"
              loading={loading}
              onPress={handleExport}
            />
          </View>

          {lastExport ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Son dışa aktarım özeti</Text>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Alışkanlık</Text>
                <Text style={styles.summaryValue}>{lastExport.habits}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Tamamlama kaydı</Text>
                <Text style={styles.summaryValue}>{lastExport.completions}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Coin işlemi</Text>
                <Text style={styles.summaryValue}>{lastExport.coinTransactions}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Mağaza satın alımı</Text>
                <Text style={styles.summaryValue}>{lastExport.purchases}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>YZ önerisi</Text>
                <Text style={styles.summaryValue}>{lastExport.aiRecommendations}</Text>
              </View>
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </AppBackground>
  );
}
