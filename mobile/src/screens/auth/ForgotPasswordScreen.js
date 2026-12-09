import { useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppBackground from '../../components/common/AppBackground';
import AppButton from '../../components/common/AppButton';
import AppInput from '../../components/common/AppInput';
import CatCharacter from '../../components/cat/CatCharacter';
import KeyboardAwareForm, { useKeyboardForm } from '../../components/forms/KeyboardAwareForm';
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
  const submittingRef = useRef(false);
  const keyboardForm = useKeyboardForm();

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: route?.params?.email ?? '' },
  });

  const submit = async ({ email }) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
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
    } finally {
      submittingRef.current = false;
    }
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <KeyboardAwareForm form={keyboardForm} contentContainerStyle={styles.content}>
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
                  {...keyboardForm.getInputProps('email', {
                    returnKeyType: 'send',
                    onSubmit: handleSubmit(submit),
                  })}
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
                    accessibilityLabel={`Destek e-postası gönder: ${SUPPORT_EMAIL}`}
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
              disabled={isSubmitting}
              onPress={handleSubmit(submit)}
            />
            <AppButton
              title="Kodum zaten var"
              variant="outline"
              disabled={isSubmitting}
              onPress={() => navigation.navigate(ROUTES.RESET_PASSWORD)}
            />
            <AppButton
              title="Girişe dön"
              variant="ghost"
              disabled={isSubmitting}
              onPress={() => navigation.goBack()}
            />
          </View>
        </KeyboardAwareForm>
      </SafeAreaView>
    </AppBackground>
  );
}
