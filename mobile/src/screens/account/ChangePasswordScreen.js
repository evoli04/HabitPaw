import { useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppBackground from '../../components/common/AppBackground';
import AppButton from '../../components/common/AppButton';
import AppInput from '../../components/common/AppInput';
import KeyboardAwareForm, { useKeyboardForm } from '../../components/forms/KeyboardAwareForm';
import { useAppDialog } from '../../contexts/DialogContext';
import { useAppTheme } from '../../hooks/useAppTheme';
import { changePassword } from '../../services/accountService';
import { getContextualErrorMessage } from '../../services/errorMessages';
import { passwordSchema } from '../auth/passwordRules';
import { createStyles } from './AccountScreen.styles';

const schema = z
  .object({
    currentPassword: z.string().min(1, 'Mevcut şifreni gir.'),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, 'Yeni şifreni tekrar gir.'),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    message: 'Yeni şifreler eşleşmiyor.',
    path: ['confirmPassword'],
  });

export default function ChangePasswordScreen({ navigation }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showDialog } = useAppDialog();
  const [formError, setFormError] = useState('');
  const submittingRef = useRef(false);
  const keyboardForm = useKeyboardForm();

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const submit = async ({ currentPassword, newPassword }) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setFormError('');
    try {
      await changePassword({ currentPassword, newPassword });
      reset();
      showDialog({
        title: 'Şifre güncellendi',
        message: 'Yeni şifren kaydedildi ve diğer cihazlardaki oturumların güvenlik için kapatıldı.',
        actions: [{ text: 'Tamam', onPress: navigation.goBack }],
      });
    } catch (error) {
      setFormError(getContextualErrorMessage(error, 'changePassword'));
    } finally {
      submittingRef.current = false;
    }
  };

  return (
    <AppBackground>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <KeyboardAwareForm form={keyboardForm} contentContainerStyle={styles.content}>
          <View style={styles.infoCard}>
            <Ionicons name="shield-checkmark-outline" size={22} color={colors.primary} />
            <View style={styles.infoCopy}>
              <Text style={styles.infoTitle}>Güvenlik bilgisi</Text>
              <Text style={styles.infoText}>
                Şifreni değiştirdiğinde bu cihazdaki oturumun yenilenir, diğer cihazlardaki oturumlar sonlandırılır.
              </Text>
            </View>
          </View>
          <View style={styles.card}>
            <Controller
              control={control}
              name="currentPassword"
              render={({ field: { onChange, onBlur, value } }) => (
                <AppInput
                  {...keyboardForm.getInputProps('currentPassword', { nextField: 'newPassword' })}
                  label="Mevcut şifre"
                  placeholder="Mevcut şifren"
                  secureTextEntry
                  autoComplete="password"
                  onBlur={onBlur}
                  onChangeText={onChange}
                  value={value}
                  error={errors.currentPassword?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="newPassword"
              render={({ field: { onChange, onBlur, value } }) => (
                <AppInput
                  {...keyboardForm.getInputProps('newPassword', { nextField: 'confirmPassword' })}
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
                  {...keyboardForm.getInputProps('confirmPassword', {
                    returnKeyType: 'done',
                    onSubmit: handleSubmit(submit),
                  })}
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
            {formError ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {formError}
              </Text>
            ) : null}
            <AppButton
              title="Şifreyi değiştir"
              loading={isSubmitting}
              disabled={isSubmitting}
              onPress={handleSubmit(submit)}
            />
          </View>
        </KeyboardAwareForm>
      </SafeAreaView>
    </AppBackground>
  );
}
