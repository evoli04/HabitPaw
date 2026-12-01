import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppBackground from '../../components/common/AppBackground';
import AppButton from '../../components/common/AppButton';
import AppInput from '../../components/common/AppInput';
import KeyboardAwareForm, { useKeyboardForm } from '../../components/forms/KeyboardAwareForm';
import { useAppDialog } from '../../contexts/DialogContext';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useAuth } from '../../hooks/useAuth';
import { updateProfile } from '../../services/accountService';
import { getProfile } from '../../services/profileService';
import { createStyles } from './AccountScreen.styles';

const schema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Görünen ad zorunludur.')
    .max(50, 'Görünen ad en fazla 50 karakter olabilir.'),
});

export default function EditProfileScreen({ navigation }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showDialog } = useAppDialog();
  const { user, updateUser } = useAuth();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState('');
  const submittingRef = useRef(false);
  const keyboardForm = useKeyboardForm();

  const profileQuery = useQuery({ queryKey: ['profile'], queryFn: getProfile });
  const initialName = profileQuery.data?.name ?? user?.name ?? '';

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { displayName: initialName },
  });

  useEffect(() => {
    if (profileQuery.data?.name && !isDirty) {
      reset({ displayName: profileQuery.data.name });
    }
  }, [isDirty, profileQuery.data?.name, reset]);

  const submit = async ({ displayName }) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setFormError('');
    try {
      const updated = await updateProfile({ displayName });
      queryClient.setQueryData(['profile'], updated);
      await queryClient.invalidateQueries({ queryKey: ['profile'] });
      updateUser(updated);
      showDialog({
        title: 'Profil güncellendi',
        message: 'Görünen adın kaydedildi.',
        actions: [{ text: 'Tamam', onPress: navigation.goBack }],
      });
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
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Profili düzenle</Text>
            <Text style={styles.infoText}>
              Uygulama içinde görünen adını buradan güncelleyebilirsin.
            </Text>
            <Controller
              control={control}
              name="displayName"
              render={({ field: { onChange, onBlur, value } }) => (
                <AppInput
                  {...keyboardForm.getInputProps('displayName', {
                    returnKeyType: 'done',
                    onSubmit: handleSubmit(submit),
                  })}
                  label="Görünen ad"
                  placeholder="Adınız"
                  autoComplete="name"
                  maxLength={50}
                  onBlur={onBlur}
                  onChangeText={onChange}
                  value={value}
                  error={errors.displayName?.message}
                />
              )}
            />
            {formError ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {formError}
              </Text>
            ) : null}
            <AppButton
              title="Değişiklikleri kaydet"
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
