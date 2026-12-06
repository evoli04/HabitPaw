import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Keyboard, Platform, Pressable, Text, View } from 'react-native';
import { z } from 'zod';
import { FREQUENCIES } from '../../constants/habits';
import { useAppTheme } from '../../hooks/useAppTheme';
import AppInput from '../common/AppInput';
import HabitActionButton from './HabitActionButton';
import { createStyles } from './HabitForm.styles';

const schema = z.object({
  title: z.string().trim().min(1, 'Başlık zorunludur.').max(100, 'Başlık en fazla 100 karakter olabilir.'),
  description: z.string().max(500, 'Açıklama en fazla 500 karakter olabilir.'),
  frequency: z.enum(['daily', 'weekdays', 'weekends']),
  reminderTime: z
    .string()
    .refine((value) => !value || /^([01]\d|2[0-3]):[0-5]\d$/.test(value), 'Saati HH:mm biçiminde girin.'),
});

function parseReminderToDate(timeString) {
  const date = new Date();
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(timeString || '')) {
    const [hours, minutes] = timeString.split(':').map(Number);
    date.setHours(hours, minutes, 0, 0);
  } else {
    date.setHours(8, 0, 0, 0);
  }
  return date;
}

function formatPickerTime(date) {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export default function HabitForm({
  defaultValues,
  submitTitle,
  loading,
  serverError,
  onSubmit,
  existingReminder = '',
  isEditing = false,
  onReminderFocus,
  onReminderBlur,
}) {
  const { colors, isDark } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [pickerVisible, setPickerVisible] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      title: defaultValues?.title ?? '',
      description: defaultValues?.description ?? '',
      frequency: defaultValues?.frequency ?? 'daily',
      reminderTime: defaultValues?.reminderTime ?? '',
    },
  });

  const submit = (values) => {
    const payload = {
      title: values.title.trim(),
      frequency: values.frequency,
    };
    const description = values.description.trim();
    if (description) {
      payload.description = description;
    } else if (isEditing && defaultValues?.description) {
      payload.description = null;
    }

    if (values.reminderTime) {
      payload.reminderTime = values.reminderTime;
    } else if (isEditing && existingReminder) {
      payload.reminderTime = null;
    }

    onSubmit(payload);
  };

  return (
    <View style={styles.form}>
      <Controller
        control={control}
        name="title"
        render={({ field: { onChange, onBlur, value } }) => (
          <AppInput
            label="Başlık"
            placeholder="Örn. Su iç"
            maxLength={100}
            onBlur={onBlur}
            onChangeText={onChange}
            value={value}
            error={errors.title?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="description"
        render={({ field: { onChange, onBlur, value } }) => (
          <AppInput
            label="Açıklama"
            placeholder="Alışkanlığınla ilgili kısa bir not"
            maxLength={500}
            multiline
            onBlur={onBlur}
            onChangeText={onChange}
            value={value}
            error={errors.description?.message}
          />
        )}
      />
      <View style={styles.group}>
        <Text style={styles.label}>Sıklık</Text>
        <Controller
          control={control}
          name="frequency"
          render={({ field: { onChange, value } }) => (
            <View style={styles.frequencyRow}>
              {FREQUENCIES.map((item) => (
                <Pressable
                  key={item.value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: value === item.value }}
                  onPress={() => onChange(item.value)}
                  style={[styles.frequency, value === item.value && styles.frequencySelected]}
                >
                  <Text
                    selectable={false}
                    style={[styles.frequencyText, value === item.value && styles.frequencyTextSelected]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        />
      </View>
      <Controller
        control={control}
        name="reminderTime"
        render={({ field: { onChange, value } }) => {
          const pickerDate = parseReminderToDate(value);

          const openPicker = () => {
            Keyboard.dismiss();
            onReminderFocus?.();
            setPickerVisible((current) => !current);
          };

          const closeAndroidPicker = () => {
            if (Platform.OS === 'android') {
              setPickerVisible(false);
              onReminderBlur?.();
            }
          };

          const handleTimeValueChange = (_event, selectedDate) => {
            closeAndroidPicker();
            if (selectedDate) {
              onChange(formatPickerTime(selectedDate));
            }
          };

          const handleTimeDismiss = () => {
            closeAndroidPicker();
          };

          return (
            <View style={styles.reminderGroup}>
              <Text style={styles.label}>Hatırlatma saati</Text>
              {Platform.OS === 'web' ? (
                <AppInput
                  placeholder="08:00"
                  maxLength={5}
                  onChangeText={onChange}
                  value={value}
                  error={errors.reminderTime?.message}
                />
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    value
                      ? `Hatırlatma saati ${value}. Değiştirmek için dokun.`
                      : 'Hatırlatma saati seç'
                  }
                  onPress={openPicker}
                  style={({ pressed }) => [styles.timeField, pressed && styles.timeFieldPressed]}
                >
                  <View pointerEvents="none" style={styles.timeFieldInner}>
                    <Ionicons
                      name="time-outline"
                      size={20}
                      color={value ? colors.primary : colors.textSecondary}
                    />
                    <Text
                      selectable={false}
                      style={[styles.timeValue, !value && styles.timePlaceholder]}
                    >
                      {value || 'Saat seç (isteğe bağlı)'}
                    </Text>
                    <Ionicons name="chevron-down" size={18} color={colors.textSecondary} />
                  </View>
                </Pressable>
              )}

              {pickerVisible && Platform.OS === 'android' ? (
                <DateTimePicker
                  value={pickerDate}
                  mode="time"
                  is24Hour
                  display="default"
                  positiveButton={{ label: 'Tamam' }}
                  negativeButton={{ label: 'Vazgeç' }}
                  onValueChange={handleTimeValueChange}
                  onDismiss={handleTimeDismiss}
                />
              ) : null}

              {pickerVisible && Platform.OS === 'ios' ? (
                <View style={styles.iosPickerCard}>
                  <DateTimePicker
                    value={pickerDate}
                    mode="time"
                    display="spinner"
                    locale="tr-TR"
                    themeVariant={isDark ? 'dark' : 'light'}
                    onValueChange={handleTimeValueChange}
                    onDismiss={handleTimeDismiss}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Saati onayla"
                    onPress={() => {
                      if (!value) onChange(formatPickerTime(pickerDate));
                      setPickerVisible(false);
                      onReminderBlur?.();
                    }}
                    style={({ pressed }) => [styles.iosDoneButton, pressed && styles.timeFieldPressed]}
                  >
                    <Text selectable={false} style={styles.iosDoneText}>Tamam</Text>
                  </Pressable>
                </View>
              ) : null}

              {errors.reminderTime?.message ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {errors.reminderTime.message}
                </Text>
              ) : null}

              {value ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Hatırlatmayı kaldır"
                  onPress={() => {
                    setPickerVisible(false);
                    onChange('');
                  }}
                  style={({ pressed }) => [styles.clearReminder, pressed && styles.clearReminderPressed]}
                >
                  <Text selectable={false} style={styles.clearReminderText}>Hatırlatmayı kaldır</Text>
                </Pressable>
              ) : null}
            </View>
          );
        }}
      />
      {serverError ? <Text accessibilityRole="alert" style={styles.error}>{serverError}</Text> : null}
      <HabitActionButton title={submitTitle} loading={loading} onPress={handleSubmit(submit)} />
    </View>
  );
}
