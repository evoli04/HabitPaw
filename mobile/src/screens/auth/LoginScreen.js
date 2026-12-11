import { useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppButton from '../../components/common/AppButton';
import AppBackground from '../../components/common/AppBackground';
import AppInput from '../../components/common/AppInput';
import CatCharacter from '../../components/cat/CatCharacter';
import KeyboardAwareForm, { useKeyboardForm } from '../../components/forms/KeyboardAwareForm';
import { ROUTES } from '../../constants/routes';
import { useAuth } from '../../hooks/useAuth';
import { useAppTheme } from '../../hooks/useAppTheme';
import { createStyles } from './LoginScreen.styles';

const schema = z.object({
  email: z.string().trim().email('Geçerli bir e-posta adresi girin.'),
  password: z.string().min(1, 'Şifrenizi girin.'),
});

export default function LoginScreen({ navigation, route }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { signIn, configurationError } = useAuth();
  const [formError, setFormError] = useState('');
  const [resetNotice, setResetNotice] = useState(Boolean(route?.params?.resetSuccess));
  const submittingRef = useRef(false);
  const keyboardForm = useKeyboardForm();
  const {
    control,
    handleSubmit,
    getValues,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: route?.params?.email ?? '', password: '' },
  });

  useEffect(() => {
    if (route?.params?.resetSuccess) {
      setResetNotice(true);
    }
    if (route?.params?.email) {
      setValue('email', route.params.email);
    }
  }, [route?.params?.email, route?.params?.resetSuccess, route?.params?.resetAt, setValue]);

  const submit = async (values) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setFormError('');
    setResetNotice(false);
    try {
      await signIn(values);
    } catch (error) {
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
            <CatCharacter mood="happy" />
            <Text style={styles.title}>Tekrar hoş geldin</Text>
            <Text style={styles.subtitle}>Paw seni ve alışkanlıklarını özledi.</Text>
          </View>
          {resetNotice ? (
            <View accessibilityRole="text" accessibilityLiveRegion="polite" style={styles.noticeBanner}>
              <Ionicons name="checkmark-circle-outline" size={20} color={colors.primary} />
              <Text style={styles.noticeText}>
                Şifren sıfırlandı. Yeni şifrenle giriş yapabilirsin.
              </Text>
            </View>
          ) : null}
          <View style={styles.glassCard}>
            <Controller
              control={control}
              name="email"
              render={({ field: { onChange, onBlur, value } }) => (
                <AppInput
                  {...keyboardForm.getInputProps('email', { nextField: 'password' })}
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
              name="password"
              render={({ field: { onChange, onBlur, value } }) => (
                <AppInput
                  {...keyboardForm.getInputProps('password', {
                    returnKeyType: 'done',
                    onSubmit: handleSubmit(submit),
                  })}
                  label="Şifre"
                  placeholder="Şifreniz"
                  secureTextEntry
                  autoComplete="password"
                  onBlur={onBlur}
                  onChangeText={onChange}
                  value={value}
                  error={errors.password?.message}
                />
              )}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Şifremi unuttum"
              disabled={isSubmitting}
              onPress={() =>
                navigation.navigate(ROUTES.FORGOT_PASSWORD, {
                  email: getValues('email')?.trim() || '',
                })
              }
              style={({ pressed }) => [styles.forgotLink, pressed && { opacity: 0.7 }]}
            >
              <Text style={styles.forgotLinkText}>Şifremi unuttum</Text>
            </Pressable>
            {configurationError || formError ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {configurationError || formError}
              </Text>
            ) : null}
            <AppButton
              title="Giriş yap"
              loading={isSubmitting}
              disabled={isSubmitting}
              onPress={handleSubmit(submit)}
            />
            <AppButton
              title="Hesap oluştur"
              variant="ghost"
              disabled={isSubmitting}
              onPress={() => navigation.navigate(ROUTES.REGISTER)}
            />
          </View>
        </KeyboardAwareForm>
      </SafeAreaView>
    </AppBackground>
  );
}
