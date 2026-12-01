import { useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppButton from '../../components/common/AppButton';
import AppBackground from '../../components/common/AppBackground';
import AppInput from '../../components/common/AppInput';
import CatCharacter from '../../components/cat/CatCharacter';
import { PRIVACY_URL, TERMS_URL, openExternalUrl } from '../../constants/legal';
import { ROUTES } from '../../constants/routes';
import { useAppDialog } from '../../contexts/DialogContext';
import { useAuth } from '../../hooks/useAuth';
import { useAppTheme } from '../../hooks/useAppTheme';
import { passwordSchema } from './passwordRules';
import { createStyles } from './RegisterScreen.styles';

const schema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Ad soyad zorunludur.')
      .max(50, 'Ad soyad en fazla 50 karakter olabilir.'),
    email: z.string().trim().email('Geçerli bir e-posta adresi girin.'),
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Şifrenizi tekrar girin.'),
    acceptTerms: z.boolean().refine((value) => value === true, {
      message: 'Devam etmek için Kullanım Koşulları ve Gizlilik Politikası\'nı kabul etmelisin.',
    }),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Şifreler eşleşmiyor.',
    path: ['confirmPassword'],
  });

export default function RegisterScreen({ navigation }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showDialog } = useAppDialog();
  const { signUp, configurationError } = useAuth();
  const [formError, setFormError] = useState('');
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      email: '',
      password: '',
      confirmPassword: '',
      acceptTerms: false,
    },
  });

  const submit = async ({ confirmPassword: _confirmPassword, acceptTerms: _acceptTerms, ...values }) => {
    setFormError('');
    try {
      await signUp(values);
    } catch (error) {
      setFormError(error.message);
    }
  };

  const handleOpenLegal = (url) => {
    openExternalUrl(url, (message) =>
      showDialog({ title: 'Bağlantı açılamadı', message, tone: 'danger' }),
    );
  };

  const field = (name, props) => (
    <Controller
      control={control}
      name={name}
      render={({ field: { onChange, onBlur, value } }) => (
        <AppInput
          {...props}
          onBlur={onBlur}
          onChangeText={onChange}
          value={value}
          error={errors[name]?.message}
        />
      )}
    />
  );

  return (
    <AppBackground>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <View style={styles.hero}>
              <CatCharacter mood="neutral" size="small" />
              <Text style={styles.title}>HabitPaw’a katıl</Text>
              <Text style={styles.subtitle}>İlk küçük adımın bugün başlasın.</Text>
            </View>
            <View style={styles.glassCard}>
              {field('name', { label: 'Ad soyad', placeholder: 'Adınız Soyadınız', autoComplete: 'name' })}
              {field('email', {
                label: 'E-posta',
                placeholder: 'ornek@eposta.com',
                keyboardType: 'email-address',
                autoCapitalize: 'none',
                autoComplete: 'email',
              })}
              {field('password', {
                label: 'Şifre',
                placeholder: 'En az 8 karakter',
                secureTextEntry: true,
                autoComplete: 'new-password',
              })}
              {field('confirmPassword', {
                label: 'Şifre tekrar',
                placeholder: 'Şifrenizi tekrar girin',
                secureTextEntry: true,
              })}
              <Controller
                control={control}
                name="acceptTerms"
                render={({ field: { onChange, value } }) => (
                  <View style={styles.consentGroup}>
                    <View style={styles.consentRow}>
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityLabel="Kullanım Koşulları ve Gizlilik Politikası'nı kabul ediyorum"
                        accessibilityState={{ checked: value }}
                        hitSlop={10}
                        onPress={() => onChange(!value)}
                        style={styles.checkboxTouch}
                      >
                        <View
                          style={[
                            styles.checkbox,
                            value && styles.checkboxChecked,
                            errors.acceptTerms && !value && styles.checkboxError,
                          ]}
                        >
                          {value ? <Ionicons name="checkmark" size={15} color={colors.white} /> : null}
                        </View>
                      </Pressable>
                      <Text style={styles.consentText} onPress={() => onChange(!value)}>
                        Kayıt olarak{' '}
                        <Text
                          accessibilityRole="link"
                          style={styles.consentLink}
                          onPress={() => handleOpenLegal(TERMS_URL)}
                        >
                          Kullanım Koşulları
                        </Text>
                        &apos;nı ve{' '}
                        <Text
                          accessibilityRole="link"
                          style={styles.consentLink}
                          onPress={() => handleOpenLegal(PRIVACY_URL)}
                        >
                          Gizlilik Politikası
                        </Text>
                        &apos;nı kabul edersin.
                      </Text>
                    </View>
                    {errors.acceptTerms ? (
                      <Text accessibilityRole="alert" style={styles.error}>
                        {errors.acceptTerms.message}
                      </Text>
                    ) : null}
                  </View>
                )}
              />
              {configurationError || formError ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {configurationError || formError}
                </Text>
              ) : null}
              <AppButton title="Kayıt ol" loading={isSubmitting} onPress={handleSubmit(submit)} />
              <AppButton
                title="Zaten hesabım var"
                variant="ghost"
                onPress={() => navigation.navigate(ROUTES.LOGIN)}
              />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </AppBackground>
  );
}
