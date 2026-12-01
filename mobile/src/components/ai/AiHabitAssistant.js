import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  PanResponder,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  Image,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROUTES } from '../../constants/routes';
import { useAppTheme } from '../../hooks/useAppTheme';
import {
  AiNotConfiguredError,
  acceptHabitSuggestions,
  suggestHabits,
} from '../../services/aiService';
import { createStyles } from './AiHabitAssistant.styles';
import { syncHabitReminder } from '../../services/notificationService';

const MINUTES = [10, 20, 30, 45];
const CONFIG_ERROR_CODES = new Set([
  'LLM_CONFIG_MISSING',
  'LLM_CONFIG_INVALID',
  'LLM_INVALID_API_KEY',
  'LLM_MODEL_NOT_FOUND',
  'LLM_BASE_URL_FORBIDDEN',
]);

export default function AiHabitAssistant() {
  const navigation = useNavigation();
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [visible, setVisible] = useState(false);
  const [goal, setGoal] = useState('');
  const [dailyMinutes, setDailyMinutes] = useState(20);
  const [result, setResult] = useState(null);
  const [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState('');
  const [needsConfig, setNeedsConfig] = useState(false);
  const [success, setSuccess] = useState('');
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const dragY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const openAiSettings = () => {
    dragY.setValue(0);
    setError('');
    setNeedsConfig(false);
    setVisible(false);
    navigation.navigate(ROUTES.AI_SETTINGS);
  };

  const close = () => {
    if (!loading && !accepting) {
      dragY.setValue(0);
      setVisible(false);
    }
  };

  const closeRef = useRef(close);
  closeRef.current = close;

  const dragResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: (_event, gesture) =>
        gesture.dy > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
      onMoveShouldSetPanResponderCapture: (_event, gesture) =>
        gesture.dy > 4 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_event, gesture) => dragY.setValue(Math.max(0, gesture.dy)),
      onPanResponderRelease: (_event, gesture) => {
        if (gesture.dy > 45 || gesture.vy > 0.55) {
          closeRef.current();
          return;
        }
        Animated.spring(dragY, {
          toValue: 0,
          useNativeDriver: true,
          tension: 70,
          friction: 10,
        }).start();
      },
      onPanResponderTerminate: () => dragY.setValue(0),
    }),
  ).current;

  const generate = async () => {
    const trimmedGoal = goal.trim();
    if (!trimmedGoal) {
      setError('Önce ulaşmak istediğin hedefi yaz.');
      setNeedsConfig(false);
      return;
    }
    setLoading(true);
    setError('');
    setNeedsConfig(false);
    setSuccess('');
    try {
      const response = await suggestHabits({
        goal: trimmedGoal,
        dailyMinutes,
        level: 'beginner',
      });
      setResult(response);
      setSelected(Array.isArray(response?.suggestions) ? response.suggestions.map((_, index) => index) : []);
    } catch (requestError) {
      setError(requestError.message);
      setNeedsConfig(
        requestError instanceof AiNotConfiguredError ||
          CONFIG_ERROR_CODES.has(requestError?.code),
      );
    } finally {
      setLoading(false);
    }
  };

  const toggleSuggestion = (index) => {
    setSelected((current) =>
      current.includes(index)
        ? current.filter((item) => item !== index)
        : [...current, index],
    );
  };

  const accept = async () => {
    if (!result?.recommendationId || selected.length === 0) return;
    setAccepting(true);
    setError('');
    try {
      const createdRaw = await acceptHabitSuggestions(result.recommendationId, selected);
      const created = Array.isArray(createdRaw) ? createdRaw : [];
      let reminderDenied = false;
      await Promise.all(
        created.map((habit) =>
          syncHabitReminder(habit).catch(() => {
            reminderDenied = true;
            return false;
          }),
        ),
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['habits'] }),
        queryClient.invalidateQueries({ queryKey: ['habits', 'today'] }),
        queryClient.invalidateQueries({ queryKey: ['progress'] }),
      ]);
      const baseMessage = `${created.length} alışkanlık listene eklendi.`;
      setSuccess(
        reminderDenied
          ? `${baseMessage} (Bildirim izni verilmediği için hatırlatma ayarlanamadı.)`
          : baseMessage,
      );
      setResult(null);
      setSelected([]);
      setGoal('');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setAccepting(false);
    }
  };

  const suggestions = Array.isArray(result?.suggestions) ? result.suggestions : [];

  return (
    <>
      {!keyboardVisible ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Paw AI alışkanlık asistanını aç"
          onPress={() => setVisible(true)}
          style={({ pressed }) => [
            styles.bubble,
            { bottom: Math.max(insets.bottom, 14) + 88 },
            pressed && styles.pressed,
          ]}
        >
          <View pointerEvents="none" style={styles.sparkle}>
            <Text selectable={false} style={styles.sparkleText}>✦</Text>
          </View>
          <Ionicons name="sparkles" size={25} color={colors.white} />
          <Text selectable={false} style={styles.bubbleLabel}>Paw AI</Text>
        </Pressable>
      ) : null}

      <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalRoot}
        >
          <Pressable style={styles.backdrop} onPress={close} />
          <Animated.View
            style={[
              styles.panel,
              { paddingBottom: Math.max(insets.bottom, 20), transform: [{ translateY: dragY }] },
            ]}
          >
            <View pointerEvents="none" style={styles.catPeek}>
              <Image
                source={require('../../../assets/cats/yandancat.png')}
                resizeMode="contain"
                style={styles.catPeekImage}
              />
            </View>
            <View style={styles.dragArea} {...dragResponder.panHandlers}>
              <View style={styles.handle} />
            </View>
            <View style={styles.header} {...dragResponder.panHandlers}>
              <View style={styles.aiIcon}>
                <Ionicons name="sparkles" size={22} color={colors.white} />
              </View>
              <View style={styles.headerCopy}>
                <Text style={styles.title}>Paw AI</Text>
                <Text style={styles.subtitle}>Hedefine uygun alışkanlıkları birlikte bulalım</Text>
              </View>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.content}
            >
              {!result ? (
                <>
                  <View style={styles.introCard}>
                    <Text style={styles.introEmoji}>🐾</Text>
                    <Text style={styles.introText}>
                      Bana hedefini anlat. Yapay zeka, mevcut rutinlerini de dikkate alarak uygulanabilir öneriler hazırlasın.
                    </Text>
                  </View>
                  <Text style={styles.label}>Hedefin nedir?</Text>
                  <TextInput
                    value={goal}
                    onChangeText={setGoal}
                    placeholder="Örn. Daha enerjik olmak istiyorum"
                    placeholderTextColor={colors.placeholder}
                    multiline
                    maxLength={300}
                    editable={!loading}
                    style={styles.input}
                  />
                  <Text style={styles.label}>Günde ayırabileceğin süre</Text>
                  <View style={styles.chips}>
                    {MINUTES.map((minutes) => (
                      <Pressable
                        key={minutes}
                        onPress={() => setDailyMinutes(minutes)}
                        style={[styles.chip, dailyMinutes === minutes && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, dailyMinutes === minutes && styles.chipTextActive]}>
                          {minutes} dk
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  {success ? (
                    <Text accessibilityRole="alert" style={styles.success}>
                      {success}
                    </Text>
                  ) : null}
                  {error ? (
                    <Text accessibilityRole="alert" style={styles.error}>
                      {error}
                    </Text>
                  ) : null}
                  {needsConfig ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Yapay Zeka Ayarlarını Aç"
                      onPress={openAiSettings}
                      style={({ pressed }) => [styles.settingsCtaButton, pressed && styles.pressed]}
                    >
                      <Ionicons name="settings-outline" size={18} color={colors.primary} />
                      <Text style={styles.settingsCtaText}>Yapay Zeka Ayarlarını Aç</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    disabled={loading}
                    onPress={generate}
                    style={({ pressed }) => [styles.primaryButton, (pressed || loading) && styles.pressed]}
                  >
                    {loading ? (
                      <>
                        <ActivityIndicator color={colors.white} />
                        <Text style={styles.primaryButtonText}>Paw öneriler hazırlıyor…</Text>
                      </>
                    ) : (
                      <>
                        <Ionicons name="sparkles" size={18} color={colors.white} />
                        <Text style={styles.primaryButtonText}>Önerileri hazırla</Text>
                      </>
                    )}
                  </Pressable>
                </>
              ) : (
                <>
                  <View style={styles.resultHeader}>
                    <View>
                      <Text style={styles.resultTitle}>Senin için öneriler</Text>
                      <Text style={styles.resultSubtitle}>Eklemek istediklerini seç</Text>
                    </View>
                    <Pressable onPress={() => { setResult(null); setSelected([]); setError(''); }}>
                      <Text style={styles.newSearch}>Yeniden sor</Text>
                    </Pressable>
                  </View>
                  {suggestions.map((suggestion, index) => {
                    const isSelected = selected.includes(index);
                    return (
                      <Pressable
                        key={`${suggestion.title}-${index}`}
                        onPress={() => toggleSuggestion(index)}
                        style={[styles.suggestion, isSelected && styles.suggestionSelected]}
                      >
                        <View style={[styles.check, isSelected && styles.checkSelected]}>
                          {isSelected ? <Ionicons name="checkmark" size={17} color={colors.white} /> : null}
                        </View>
                        <View style={styles.suggestionCopy}>
                          <Text style={styles.suggestionTitle}>{suggestion.title}</Text>
                          <Text style={styles.suggestionDescription}>{suggestion.description}</Text>
                          <Text style={styles.reason}>✦ {suggestion.reason}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                  {error ? (
                    <Text accessibilityRole="alert" style={styles.error}>
                      {error}
                    </Text>
                  ) : null}
                  <Pressable
                    disabled={accepting || selected.length === 0}
                    onPress={accept}
                    style={({ pressed }) => [
                      styles.primaryButton,
                      (pressed || accepting) && styles.pressed,
                      selected.length === 0 && styles.disabled,
                    ]}
                  >
                    {accepting ? <ActivityIndicator color={colors.white} /> : (
                      <Text style={styles.primaryButtonText}>Seçilenleri ekle ({selected.length})</Text>
                    )}
                  </Pressable>
                </>
              )}
            </ScrollView>
          </Animated.View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
