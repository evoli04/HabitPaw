import { useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppBackground from '../../components/common/AppBackground';
import AppButton from '../../components/common/AppButton';
import AppInput from '../../components/common/AppInput';
import { useAppDialog } from '../../contexts/DialogContext';
import { useAppTheme } from '../../hooks/useAppTheme';
import { deleteAccount } from '../../services/accountService';
import { getContextualErrorMessage } from '../../services/errorMessages';
import { createStyles } from './AccountScreen.styles';

const DELETED_ITEMS = [
  'Profil bilgilerin (e-posta adresin ve görünen adın)',
  'Tüm alışkanlıkların ve günlük tamamlama kayıtların',
  'Coin bakiyen, işlem geçmişin ve mağaza aksesuarların',
  'Yapay zeka öneri geçmişin ve bu cihazdaki kayıtlı YZ anahtarın',
  'Aktif oturumların ve zamanlanmış bildirimlerin',
];

const schema = z.object({
  password: z.string().min(1, 'Hesabını silmek için şifreni girmelisin.'),
});

export default function DeleteAccountScreen() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showDialog } = useAppDialog();
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { password: '' },
  });

  const performDelete = async (password) => {
    setFormError('');
    setDeleting(true);
    try {
      await deleteAccount(password);
    } catch (error) {
      setFormError(getContextualErrorMessage(error, 'deleteAccount'));
    } finally {
      setDeleting(false);
    }
  };

  const confirmDelete = ({ password }) => {
    Keyboard.dismiss();
    showDialog({
      title: 'Hesabını kalıcı olarak sil?',
      message: 'Bu işlem geri alınamaz. Tüm verilerin kalıcı olarak silinecek.',
      tone: 'danger',
      actions: [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Evet, hesabımı sil',
          style: 'destructive',
          onPress: () => performDelete(password),
        },
      ],
    });
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
              <View accessibilityRole="alert" style={styles.dangerCard}>
                <Ionicons name="warning-outline" size={24} color={colors.danger} />
                <View style={styles.infoCopy}>
                  <Text style={styles.dangerTitle}>Bu işlem geri alınamaz</Text>
                  <Text style={styles.infoText}>
                    Hesabını sildiğinde verilerin hemen kaldırılır ve kurtarılamaz. İstersen önce "Verilerimi indir" ekranından yedeğini alabilirsin.
                  </Text>
                </View>
              </View>

              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Silinecek veriler</Text>
                <View style={styles.list}>
                  {DELETED_ITEMS.map((item) => (
                    <View key={item} style={styles.listItem}>
                      <Text style={styles.bullet}>•</Text>
                      <Text style={styles.listText}>{item}</Text>
                    </View>
                  ))}
                </View>
              </View>

              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Şifre ile onayla</Text>
                <Controller
                  control={control}
                  name="password"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <AppInput
                      label="Mevcut şifren"
                      placeholder="Onaylamak için şifreni gir"
                      secureTextEntry
                      autoComplete="password"
                      onBlur={onBlur}
                      onChangeText={onChange}
                      value={value}
                      error={errors.password?.message}
                    />
                  )}
                />
                {formError ? (
                  <Text accessibilityRole="alert" style={styles.error}>
                    {formError}
                  </Text>
                ) : null}
                <AppButton
                  title="Hesabımı kalıcı olarak sil"
                  variant="danger"
                  icon="trash-outline"
                  loading={deleting}
                  onPress={handleSubmit(confirmDelete)}
                />
              </View>
            </ScrollView>
          </TouchableWithoutFeedback>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </AppBackground>
  );
}
