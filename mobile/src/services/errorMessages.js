import { SUPPORT_EMAIL } from '../constants/legal';

const ERROR_MESSAGES_BY_CODE = {
  // Auth & validation codes (AuthService, ValidationPipe, ApiExceptionFilter)
  EMAIL_TAKEN: 'Bu e-posta adresiyle kayıtlı bir hesap zaten var.',
  INVALID_CREDENTIALS: 'E-posta veya şifre hatalı.',
  INVALID_RESET_CODE: 'Sıfırlama kodu geçersiz, süresi dolmuş veya deneme hakkı doldu.',
  PASSWORD_RESET_UNAVAILABLE: `Şifre sıfırlama hizmeti şu anda kullanılamıyor. Destek için ${SUPPORT_EMAIL} adresine yazabilirsin.`,
  VALIDATION_FAILED: 'Lütfen girdiğiniz bilgileri kontrol edin.',
  VALIDATION_ERROR: 'Lütfen girdiğiniz bilgileri kontrol edin.',
  THROTTLED: 'Çok fazla istek gönderdiniz. Lütfen biraz bekleyip tekrar deneyin.',
  REFRESH_TOKEN_REUSED: 'Oturum güvenliği nedeniyle çıkış yapıldı. Lütfen yeniden giriş yapın.',
  INVALID_REFRESH_TOKEN: 'Oturumunuzun süresi doldu. Lütfen yeniden giriş yapın.',
  UNAUTHORIZED: 'Oturumunuzun süresi doldu. Lütfen yeniden giriş yapın.',
  FORBIDDEN: 'Bu işlem için yetkiniz bulunmuyor.',
  NOT_FOUND: 'İstenen kayıt bulunamadı.',
  SERVICE_UNAVAILABLE: 'Hizmet şu anda kullanılamıyor. Lütfen biraz sonra tekrar deneyin.',
  BAD_GATEWAY: 'Sunucuya şu anda ulaşılamıyor. Lütfen biraz sonra tekrar deneyin.',
  GATEWAY_TIMEOUT: 'Sunucu yanıtı zaman aşımına uğradı. Lütfen tekrar deneyin.',
  INTERNAL_SERVER_ERROR: 'Sunucuda beklenmeyen bir hata oluştu. Lütfen biraz sonra tekrar deneyin.',

  // Shop / Coins / Habits defensive semantic codes
  // (Current backend shop/habits services also return Turkish messages via BAD_REQUEST / CONFLICT,
  //  so BAD_REQUEST and CONFLICT are intentionally omitted here to preserve those specific messages.)
  INSUFFICIENT_COINS: 'Bu işlem için yeterli coinin yok.',
  SHOP_ITEM_ALREADY_OWNED: 'Bu aksesuara zaten sahipsin.',
  ITEM_ALREADY_OWNED: 'Bu aksesuara zaten sahipsin.',
  SHOP_ITEM_NOT_OWNED: 'Sahip olmadığın bir aksesuarı kuşanamazsın.',
  ITEM_NOT_OWNED: 'Sahip olmadığın bir aksesuarı kuşanamazsın.',
  SHOP_ITEM_NOT_FOUND: 'Seçilen mağaza ürünü bulunamadı.',
  HABIT_NOT_FOUND: 'Alışkanlık bulunamadı.',
  HABIT_NOT_COMPLETED: 'Ödülü alabilmek için önce alışkanlığı bugün tamamlamalısın.',
  FREEZE_LIMIT_REACHED: 'En fazla 2 dondurma taşıyabilirsin.',
  REWARD_ALREADY_CLAIMED: 'Bugünkü ödülü zaten aldın.',

  // BYOK / LLM codes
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

const CONTEXTUAL_INVALID_CREDENTIALS = {
  changePassword: 'Mevcut şifren hatalı.',
  deleteAccount: 'Girdiğin şifre hatalı.',
  login: 'E-posta veya şifre hatalı.',
};

export function getErrorMessageForCode(code) {
  if (!code || typeof code !== 'string') return null;
  return ERROR_MESSAGES_BY_CODE[code] ?? null;
}

export function getContextualErrorMessage(error, context = 'login') {
  if (error?.code === 'INVALID_CREDENTIALS') {
    return CONTEXTUAL_INVALID_CREDENTIALS[context] ?? ERROR_MESSAGES_BY_CODE.INVALID_CREDENTIALS;
  }
  return error?.message || 'Beklenmeyen bir hata oluştu.';
}
