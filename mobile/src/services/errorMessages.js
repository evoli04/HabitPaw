const ERROR_MESSAGES_BY_CODE = {
  EMAIL_TAKEN: 'Bu e-posta adresiyle kayıtlı bir hesap zaten var.',
  INVALID_CREDENTIALS: 'E-posta veya şifre hatalı.',
  VALIDATION_FAILED: 'Lütfen girdiğiniz bilgileri kontrol edin.',
  THROTTLED: 'Çok fazla istek gönderdiniz. Lütfen biraz bekleyip tekrar deneyin.',
  REFRESH_TOKEN_REUSED: 'Oturum güvenliği nedeniyle çıkış yapıldı. Lütfen yeniden giriş yapın.',
  INVALID_REFRESH_TOKEN: 'Oturumunuzun süresi doldu. Lütfen yeniden giriş yapın.',
  UNAUTHORIZED: 'Oturumunuzun süresi doldu. Lütfen yeniden giriş yapın.',
  LLM_CONFIG_MISSING: 'Yapay zeka sağlayıcısı veya API anahtarı eksik. Ayarlardan yapılandırın.',
  LLM_CONFIG_INVALID: 'Yapay zeka ayarları geçersiz. Sağlayıcı, model veya adres bilgisini kontrol edin.',
  LLM_BASE_URL_FORBIDDEN: 'Özel sunucu adresi güvenlik kurallarına uygun değil. Geçerli bir HTTPS adresi girin.',
  LLM_INVALID_API_KEY: 'API anahtarı geçersiz veya yetkisiz.',
  LLM_MODEL_NOT_FOUND: 'Seçilen model bulunamadı. Model adını kontrol edin.',
  LLM_REFUSED: 'Yapay zeka modeli bu isteği yanıtlamayı reddetti.',
  LLM_BAD_OUTPUT: 'Yapay zeka yanıtı beklenen biçimde alınamadı. Lütfen tekrar deneyin.',
  LLM_RATE_LIMITED: 'Yapay zeka sağlayıcısının istek veya kota sınırı aşıldı. Daha sonra tekrar deneyin.',
  LLM_PROVIDER_ERROR: 'Yapay zeka sağlayıcısıyla iletişim kurulamadı. Lütfen tekrar deneyin.',
  LLM_TIMEOUT: 'Yapay zeka yanıtı zaman aşımına uğradı. Lütfen tekrar deneyin.',
};

export function getErrorMessageForCode(code) {
  if (!code || typeof code !== 'string') return null;
  return ERROR_MESSAGES_BY_CODE[code] ?? null;
}
