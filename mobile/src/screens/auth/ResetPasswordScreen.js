import { useEffect, useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppBackground from '../../components/common/AppBackground';
import AppButton from '../../components/common/AppButton';
import AppInput from '../../components/common/AppInput';
import { SUPPORT_EMAIL, SUPPORT_MAILTO, openExternalUrl } from '../../constants/legal';
import { ROUTES } from '../../constants/routes';
import { useAppDialog } from '../../contexts/DialogContext';
import { useAuth } from '../../hooks/useAuth';
import { useAppTheme } from '../../hooks/useAppTheme';
import { resetPassword } from '../../services/accountService';
import { passwordSchema } from './passwordRules';
import { createStyles } from './ForgotPasswordScreen.styles';

const schema = z
  .object({
    email: z.string().trim().email('Geçerli bir e-posta adresi girin.'),
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'E-postandaki 6 haneli sayısal kodu girin.'),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, 'Yeni şifreni tekrar girin.'),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    message: 'Şifreler eşleşmiyor.',
    path: ['confirmPassword'],
  });

export default function ResetPasswordScreen({ navigation, route }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showDialog } = useAppDialog();
  const { configurationError } = useAuth();
  const [formError, setFormError] = useState('');
  const [serviceUnavailable, setServiceUnavailable] = useState(false);

  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      email: route?.params?.email ?? '',
      code: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  useEffect(() => {
    if (route?.params?.email) {
      setValue('email', route.params.email);
    }
  }, [route?.params?.email, setValue]);

  const submit = async ({ email, code, newPassword }) => {
    setFormError('');
    setServiceUnavailable(false);
    try {
      await resetPassword({ email, code, newPassword });
      navigation.navigate(ROUTES.LOGIN, {
        resetSuccess: true,
        email: email.trim().toLowerCase(),
      });
    } catch (error) {
      if (error?.code === 'PASSWORD_RESET_UNAVAILABLE') {
        setServiceUnavailable(true);
      }
      setFormError(error.message);
    }
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
              <View style={styles.hero}>
                <Text style={styles.title}>Yeni şifre belirle</Text>
                <Text style={styles.subtitle}>
                  E-postana gelen 6 haneli kodu ve yeni şifreni gir.
                </Text>
              </View>
              {route?.params?.codeSent ? (
                <View accessibilityRole="status" style={styles.noticeBanner}>
                  <Ionicons name="mail-outline" size={20} color={colors.primary} />
                  <Text style={styles.noticeText}>
                    Eğer bu e-postayla kayıtlı bir hesap varsa 6 haneli doğrulama kodu gönderildi. Kod 15 dakika geçerlidir.
                  </Text>
                </View>
              ) : null}
              <View style={styles.glassCard}>
                <Controller
                  control={control}
                  name="email"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <AppInput
                      label="E-posta"
                      placeholder="ornek@eposta.com"
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoComplete="email"
                      onBlur={onBlur}
                      onChangeText={onChange}
                      value={value}
                      error={errors.email?.message}
                    />
                  )}
                />
                <Controller
                  control={control}
                  name="code"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <AppInput
                      label="Doğrulama kodu"
                      placeholder="6 haneli kod"
                      keyboardType="number-pad"
                      maxLength={6}
                      onBlur={onBlur}
                      onChangeText={(text) => onChange(text.replace(/[^0-9]/g, ''))}
                      value={value}
                      error={errors.code?.message}
                    />
                  )}
                />
                <Controller
                  control={control}
                  name="newPassword"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <AppInput
                      label="Yeni şifre"
                      placeholder="En az 8 karakter"
                      secureTextEntry
                      autoComplete="new-password"
                      onBlur={onBlur}
                      onChangeText={onChange}
                      value={value}
                      error={errors.newPassword?.message}
                    />
                  )}
                />
                <Controller
                  control={control}
                  name="confirmPassword"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <AppInput
                      label="Yeni şifre tekrar"
                      placeholder="Yeni şifreni tekrar gir"
                      secureTextEntry
                      onBlur={onBlur}
                      onChangeText={onChange}
                      value={value}
                      error={errors.confirmPassword?.message}
                    />
                  )}
                />
                {configurationError || formError ? (
                  serviceUnavailable ? (
                    <View accessibilityRole="alert" style={styles.errorCard}>
                      <Text style={styles.error}>{formError}</Text>
                      <Pressable
                        accessibilityRole="link"
                        onPress={() =>
                          openExternalUrl(SUPPORT_MAILTO, (msg) =>
                            showDialog({ title: 'E-posta açılamadı', message: msg, tone: 'danger' }),
                          )
                        }
                        style={styles.supportLink}
                      >
                        <Text style={styles.supportLinkText}>{SUPPORT_EMAIL}</Text>
                      </Pressable>
                    </View>
                  ) : (
                    <Text accessibilityRole="alert" style={styles.error}>
                      {configurationError || formError}
                    </Text>
                  )
                ) : null}
                <AppButton
                  title="Şifreyi güncelle"
                  loading={isSubmitting}
                  onPress={handleSubmit(submit)}
                />
                <AppButton
                  title="Yeni kod iste"
                  variant="ghost"
                  onPress={() => navigation.goBack()}
                />
              </View>
            </ScrollView>
          </TouchableWithoutFeedback>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </AppBackground>
  );
}
