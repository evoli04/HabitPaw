import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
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
import LoadingScreen from '../../components/common/LoadingScreen';
import { LLM_PROVIDERS, getLlmProviderSpec } from '../../constants/llmProviders';
import { useAppTheme } from '../../hooks/useAppTheme';
import { testConnection } from '../../services/aiService';
import { clearLlmConfig, getLlmConfig, setLlmConfig } from '../../services/secureStorage';
import { createStyles } from './AiSettingsScreen.styles';

function maskApiKey(apiKey) {
  if (!apiKey || apiKey.length < 4) return '••••';
  return `••••${apiKey.slice(-4)}`;
}

export default function AiSettingsScreen() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [loadingInitial, setLoadingInitial] = useState(true);
  const [savedConfig, setSavedConfig] = useState(null);
  const [provider, setProvider] = useState('gemini');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [model, setModel] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [errors, setErrors] = useState({});
  const [feedback, setFeedback] = useState(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let mounted = true;
    getLlmConfig()
      .then((config) => {
        if (!mounted || !config) return;
        const spec = getLlmProviderSpec(config.provider);
        if (spec) {
          setProvider(spec.id);
          setModel(config.model ?? '');
          setBaseUrl(config.baseUrl ?? '');
          setSavedConfig(config);
        }
      })
      .finally(() => {
        if (mounted) setLoadingInitial(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const spec = getLlmProviderSpec(provider) ?? LLM_PROVIDERS[0];
  const hasSavedKeyForProvider = Boolean(savedConfig?.apiKey && savedConfig.provider === provider);
  const maskedKey = hasSavedKeyForProvider ? maskApiKey(savedConfig.apiKey) : '';
  const busy = testing || saving || deleting;

  const handleSelectProvider = (nextProviderId) => {
    if (busy || nextProviderId === provider) return;
    setProvider(nextProviderId);
    setErrors({});
    setFeedback(null);
    if (savedConfig?.provider === nextProviderId) {
      setModel(savedConfig.model ?? '');
      setBaseUrl(savedConfig.baseUrl ?? '');
    } else {
      setModel('');
      setBaseUrl('');
    }
  };

  const validateAndBuildConfig = () => {
    const nextErrors = {};
    const effectiveApiKey =
      apiKeyInput.trim() || (hasSavedKeyForProvider ? savedConfig.apiKey.trim() : '');
    const trimmedModel = model.trim();
    const trimmedBaseUrl = baseUrl.trim();

    if (!effectiveApiKey) {
      nextErrors.apiKey = 'API anahtarı zorunludur.';
    } else if (effectiveApiKey.length < 8 || effectiveApiKey.length > 512) {
      nextErrors.apiKey = 'API anahtarı 8 ile 512 karakter arasında olmalıdır.';
    }

    if (spec.modelRequired && !trimmedModel) {
      nextErrors.model = `${spec.label} için model kimliği zorunludur.`;
    }

    if (spec.requiresBaseUrl) {
      if (!trimmedBaseUrl) {
        nextErrors.baseUrl = 'OpenAI uyumlu sağlayıcı için Base URL zorunludur.';
      } else if (!/^https?:\/\/\S+$/i.test(trimmedBaseUrl)) {
        nextErrors.baseUrl = 'Geçerli bir URL girin (örn. https://openrouter.ai/api/v1).';
      }
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return null;
    }

    return {
      provider: spec.id,
      apiKey: effectiveApiKey,
      model: trimmedModel,
      baseUrl: spec.requiresBaseUrl ? trimmedBaseUrl : '',
    };
  };

  const handleTestConnection = async () => {
    Keyboard.dismiss();
    setFeedback(null);
    const config = validateAndBuildConfig();
    if (!config) return;

    setTesting(true);
    try {
      const result = await testConnection(config);
      setFeedback({
        tone: 'success',
        text: `Bağlantı başarılı (${result.model}, ${result.latencyMs} ms).`,
      });
    } catch (error) {
      setFeedback({
        tone: 'danger',
        text: error.message || 'Bağlantı testi başarısız oldu.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    Keyboard.dismiss();
    setFeedback(null);
    const config = validateAndBuildConfig();
    if (!config) return;

    setSaving(true);
    try {
      const persisted = await setLlmConfig(config);
      setSavedConfig(persisted);
      setApiKeyInput('');
      setFeedback({
        tone: 'success',
        text: 'Yapay zeka ayarların bu cihaza kaydedildi.',
      });
    } catch {
      setFeedback({
        tone: 'danger',
        text: 'Ayarlar kaydedilirken bir sorun oluştu.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteKey = async () => {
    Keyboard.dismiss();
    setFeedback(null);
    setDeleting(true);
    try {
      await clearLlmConfig();
      setSavedConfig(null);
      setApiKeyInput('');
      setModel('');
      setBaseUrl('');
      setErrors({});
      setFeedback({
        tone: 'success',
        text: 'Kayıtlı API anahtarı cihazdan silindi.',
      });
    } catch {
      setFeedback({
        tone: 'danger',
        text: 'Kayıtlı anahtar silinemedi.',
      });
    } finally {
      setDeleting(false);
    }
  };

  if (loadingInitial) {
    return <LoadingScreen message="Yapay zeka ayarları yükleniyor…" />;
  }

  return (
    <AppBackground>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.content}
            >
              <View style={styles.noteCard}>
                <Ionicons name="shield-checkmark-outline" size={22} color={colors.primary} />
                <Text style={styles.noteText}>
                  API anahtarın yalnızca bu cihazda saklanır ve sadece seçtiğin yapay zeka
                  sağlayıcısına iletilmek üzere HabitPaw sunucusuna gönderilir.
                </Text>
              </View>

              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Sağlayıcı</Text>
                <View accessibilityRole="radiogroup" style={styles.providerGrid}>
                  {LLM_PROVIDERS.map((item) => {
                    const selected = item.id === provider;
                    return (
                      <Pressable
                        key={item.id}
                        accessibilityRole="radio"
                        accessibilityLabel={item.label}
                        accessibilityState={{ selected, checked: selected }}
                        onPress={() => handleSelectProvider(item.id)}
                        style={({ pressed }) => [
                          styles.providerOption,
                          selected && styles.providerOptionSelected,
                          pressed && { opacity: 0.78 },
                        ]}
                      >
                        <View style={[styles.radio, selected && styles.radioSelected]}>
                          {selected ? <View style={styles.radioDot} /> : null}
                        </View>
                        <Text
                          style={[
                            styles.providerLabel,
                            selected && styles.providerLabelSelected,
                          ]}
                        >
                          {item.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.fieldGroup}>
                  <AppInput
                    label="API anahtarı"
                    placeholder={
                      hasSavedKeyForProvider
                        ? `${maskedKey} (değiştirmek için yaz)`
                        : 'API anahtarını gir'
                    }
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    value={apiKeyInput}
                    onChangeText={(text) => {
                      setApiKeyInput(text);
                      if (errors.apiKey) setErrors((prev) => ({ ...prev, apiKey: undefined }));
                    }}
                    error={errors.apiKey}
                  />
                  {hasSavedKeyForProvider ? (
                    <View style={styles.savedKeyBadge}>
                      <Ionicons name="key-outline" size={15} color={colors.primary} />
                      <Text style={styles.savedKeyText}>Kayıtlı anahtar: {maskedKey}</Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.fieldGroup}>
                  <AppInput
                    label={spec.modelRequired ? 'Model (zorunlu)' : 'Model (isteğe bağlı)'}
                    placeholder={spec.modelPlaceholder}
                    autoCapitalize="none"
                    autoCorrect={false}
                    value={model}
                    onChangeText={(text) => {
                      setModel(text);
                      if (errors.model) setErrors((prev) => ({ ...prev, model: undefined }));
                    }}
                    error={errors.model}
                  />
                  {!spec.modelRequired && spec.defaultModel ? (
                    <Text style={styles.helperText}>
                      Boş bırakılırsa varsayılan olarak {spec.defaultModel} kullanılır.
                    </Text>
                  ) : null}
                </View>

                {spec.requiresBaseUrl ? (
                  <AppInput
                    label="Base URL (zorunlu)"
                    placeholder={spec.baseUrlPlaceholder}
                    keyboardType="url"
                    autoCapitalize="none"
                    autoCorrect={false}
                    value={baseUrl}
                    onChangeText={(text) => {
                      setBaseUrl(text);
                      if (errors.baseUrl) setErrors((prev) => ({ ...prev, baseUrl: undefined }));
                    }}
                    error={errors.baseUrl}
                  />
                ) : null}
              </View>

              {feedback ? (
                <View
                  accessibilityRole="alert"
                  style={[
                    styles.feedbackCard,
                    feedback.tone === 'success' ? styles.feedbackSuccess : styles.feedbackDanger,
                  ]}
                >
                  <Ionicons
                    name={
                      feedback.tone === 'success'
                        ? 'checkmark-circle-outline'
                        : 'alert-circle-outline'
                    }
                    size={20}
                    color={feedback.tone === 'success' ? colors.success : colors.danger}
                  />
                  <Text
                    style={[
                      styles.feedbackText,
                      feedback.tone === 'success'
                        ? styles.feedbackSuccessText
                        : styles.feedbackDangerText,
                    ]}
                  >
                    {feedback.text}
                  </Text>
                </View>
              ) : null}

              <View style={styles.actions}>
                <AppButton
                  title="Bağlantıyı test et"
                  variant="outline"
                  icon="pulse-outline"
                  loading={testing}
                  disabled={busy}
                  onPress={handleTestConnection}
                />
                <AppButton
                  title="Kaydet"
                  icon="save-outline"
                  loading={saving}
                  disabled={busy}
                  onPress={handleSave}
                />
                <AppButton
                  title="Anahtarı sil"
                  variant="danger"
                  icon="trash-outline"
                  loading={deleting}
                  disabled={busy || !savedConfig}
                  onPress={handleDeleteKey}
                />
              </View>
            </ScrollView>
          </TouchableWithoutFeedback>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </AppBackground>
  );
}
