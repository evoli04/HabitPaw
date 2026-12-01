import { useMemo, useState } from 'react';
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
import CatCharacter from '../../components/cat/CatCharacter';
import { SUPPORT_EMAIL, SUPPORT_MAILTO, openExternalUrl } from '../../constants/legal';
import { ROUTES } from '../../constants/routes';
import { useAppDialog } from '../../contexts/DialogContext';
import { useAuth } from '../../hooks/useAuth';
import { useAppTheme } from '../../hooks/useAppTheme';
import { requestPasswordReset } from '../../services/accountService';
import { createStyles } from './ForgotPasswordScreen.styles';

const schema = z.object({
  email: z.string().trim().email('Geçerli bir e-posta adresi girin.'),
});

export default function ForgotPasswordScreen({ navigation, route }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showDialog } = useAppDialog();
  const { configurationError } = useAuth();
  const [formError, setFormError] = useState('');
  const [serviceUnavailable, setServiceUnavailable] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: route?.params?.email ?? '' },
  });

  const submit = async ({ email }) => {
    setFormError('');
    setServiceUnavailable(false);
    try {
      await requestPasswordReset(email);
      navigation.navigate(ROUTES.RESET_PASSWORD, {
        email: email.trim().toLowerCase(),
        codeSent: true,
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
                <CatCharacter mood="sleepy" size="small" />
                <Text style={styles.title}>Şifreni mi unuttun?</Text>
                <Text style={styles.subtitle}>
                  Kayıtlı e-posta adresini gir, sana 6 haneli doğrulama kodu gönderelim.
                </Text>
              </View>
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
                  title="Sıfırlama kodu gönder"
                  loading={isSubmitting}
                  onPress={handleSubmit(submit)}
                />
                <AppButton
                  title="Kodum zaten var"
                  variant="outline"
                  onPress={() => navigation.navigate(ROUTES.RESET_PASSWORD)}
                />
                <AppButton
                  title="Girişe dön"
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
