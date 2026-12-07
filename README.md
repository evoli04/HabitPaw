# 🐾 HabitPaw

**React Native (Expo) • NestJS • Prisma • PostgreSQL • BYOK AI**

HabitPaw, kullanıcıların günlük alışkanlıklarını takip etmelerini, sürdürülebilir rutinler oluşturmalarını ve motivasyonlarını artırmalarını sağlayan yapay zekâ destekli bir mobil alışkanlık takip uygulamasıdır.

Uygulamada bulunan sanal kedi karakteri **Paw**, kullanıcının günlük alışkanlıklarını tamamlama durumuna göre farklı ruh halleri sergileyerek alışkanlık kazanma sürecini daha eğlenceli ve motive edici hale getirir.

---

# 🌟 Özellikler

## 🤖 Yapay Zekâ Destekli Alışkanlık Önerileri (BYOK)

* **Kendi Anahtarını Getir (BYOK) mimarisi:** Sunucu hiçbir LLM API anahtarı saklamaz ve loglamaz.
* Kullanıcılar mobil uygulamadaki **Yapay Zeka Ayarları** ekranından kendi sağlayıcı ve API anahtarlarını girer; anahtar yalnızca cihazda (`expo-secure-store`) saklanır ve bağlantı testi (`POST /api/ai/test-connection`) veya öneri istendiğinde seçilen sağlayıcıya iletilmek üzere backend üzerinden geçirilir.
* Desteklenen sağlayıcılar:
  * **Google Gemini** (`@google/genai`)
  * **OpenAI** (`openai`)
  * **Anthropic Claude** (`@anthropic-ai/sdk`)
  * **OpenAI uyumlu özel uç noktalar** (OpenRouter, Groq, DeepSeek, Mistral vb.)
* Hedefe ve mevcut alışkanlıklara göre günlük görev önerisi ve tek dokunuşla kabul etme akışı.

## 📝 Alışkanlık Yönetimi ve Saat Dilimi

* Alışkanlık oluşturma, düzenleme, silme ve **duraklatma / devam ettirme** (`isActive`)
* Günlük (`daily`), hafta içi (`weekdays`) ve hafta sonu (`weekends`) programları
* Yerel bildirimler için 24 saatlik **hatırlatma saat seçici** (`@react-native-community/datetimepicker`) ve hatırlatmayı kaldırma desteği
* İsteklerde `X-Timezone` (IANA saat dilimi, ör. `Europe/Istanbul`) başlığıyla kullanıcının yerel gününe göre doğru tamamlama, ödül ve seri hesabı

## 🐱 Sanal Kedi Sistemi (Paw), Coin ve Mağaza

* Günlük tamamlanma oranına göre değişen **5 ruh hali** (Üzgün, Uykulu, Normal, Mutlu, Kutlama)
* Sunucuda tutulan işlem defteriyle (`coin_transactions`) tamamlanan her alışkanlık için günde bir kez **30 coin** ödülü
* Sunucu doğrulamalı **Paw Mağazası** (`user_shop_items`): Papyon, Madalya, Parti şapkası ve Altın kolye aksesuarlarını coin ile açma ve kuşanma (uygulama içi satın alma veya gerçek para değeri yoktur)

## 📊 İlerleme ve Seri (Streak) Takibi

* Günlük ilerleme kartı ve tamamlama oranı
* Haftalık ve aylık ilerleme istatistikleri ile günlük tamamlanma çubuk grafiği (`GET /api/progress?range=week|month`)
* En verimli gün özeti ve alışkanlık bazlı mevcut / en uzun **seri (streak)** takibi (`GET /api/habits/:id/streak`)

## 👤 Kullanıcı ve Hesap Yönetimi

* E-posta ve parola ile kayıt olma ve giriş yapma (self-hosted JWT + dönen refresh token, `scrypt` parola özeti, IP ve hesap bazlı giriş hız sınırı)
* Görünen ad düzenleme (`PATCH /api/auth/me`) ve parola değiştirme (`POST /api/auth/change-password`)
* E-posta ile 6 haneli doğrulama kodu üzerinden **şifre sıfırlama** (`POST /api/auth/forgot-password` ve `reset-password`)
* **Veri dışa aktarma** (`GET /api/auth/me/export` ile JSON indirme/paylaşma)
* Uygulama içi (**Profil → Hesabı Sil**) ve web üzerinden (`web/delete-account.html`) kalıcı hesap silme (`DELETE /api/auth/me`)
* Sistem, Açık ve Koyu tema desteği

---

# 🛠 Kullanılan Teknolojiler

## Mobil (`mobile/`)

* React Native 0.88 & Expo SDK 58 *(mağazadaki Expo Go sürümünü izler — aşağıdaki nota bakın)*
* `@tanstack/react-query`, `react-hook-form`, `zod`
* `expo-secure-store` (token ve BYOK anahtar saklama), `expo-notifications`, `@react-native-community/datetimepicker`, `expo-file-system`, `expo-sharing`

## Backend (`backend/`)

* NestJS 11, TypeScript, `helmet`, `@nestjs/throttler`
* Prisma ORM (`@prisma/client` 6)
* Self-hosted JWT kimlik doğrulaması (`@nestjs/jwt`, `passport-jwt`, `node:crypto` `scrypt`)
* `nodemailer` (şifre sıfırlama SMTP gönderimi)
* Yapay zekâ adaptörleri: `@google/genai`, `openai`, `@anthropic-ai/sdk`

## Veritabanı

* PostgreSQL (geliştirmede yerel PostgreSQL; canlı sunucuda PostgreSQL 14)

## Web, Deploy ve Mağaza (`web/`, `deploy/`, `store/`)

* `web/`: Harici bağımlılıksız Türkçe statik tanıtım sitesi, KVKK uyumlu gizlilik politikası, kullanım koşulları ve hesap silme sayfası (GitHub Pages: `https://semi-bicer.github.io/HabitPaw`)
* `deploy/`: Ubuntu 22.04 için Caddy 2 (otomatik HTTPS + API proxy + isteğe bağlı statik ayna), PM2, izole `logrotate`, otomatik `pg_dump` yedekleme, GitHub Pages/Releases yayın betiği (`deploy/publish-pages.sh`) ve uçtan uca API duman testi (`deploy/smoke-test.mjs`)
* `store/`: Google Play mağaza listeleri (TR/EN), veri güvenliği, IARC/hedef kitle, inceleme erişimi, simge/özellik grafiği ve yayın kontrol listesi

---

# 📂 Proje Yapısı

```text
habitpaw/
│
├── mobile/                   # Expo / React Native mobil uygulaması
│   ├── assets/               # Uygulama ikonları, Paw kedi ve mağaza görselleri
│   ├── scripts/              # build-android-release.sh
│   └── src/                  # Bileşenler, ekranlar, servisler, tema ve bağlamlar
│
├── backend/                  # NestJS API
│   ├── docs/                 # Veritabanı, deploy, performans ve modül belgeleri
│   ├── prisma/               # schema.prisma ve migration dosyaları
│   ├── src/
│   │   ├── ai/               # BYOK LLM adaptörleri (Gemini, OpenAI, Anthropic, OpenAI uyumlu)
│   │   ├── app-config/       # GET /api/app-config (minimum sürüm, bakım modu)
│   │   ├── auth/             # JWT + refresh token + scrypt + şifre sıfırlama + dışa aktarma + silme
│   │   ├── coins/            # Coin defteri ve günlük ödül
│   │   ├── common/           # Health, filtre, middleware ve istek kimliği
│   │   ├── config/           # Joi env doğrulaması
│   │   ├── habits/           # Alışkanlık CRUD, tamamlama, duraklatma ve seri
│   │   ├── mail/             # SMTP e-posta gönderimi
│   │   ├── prisma/           # Prisma servisi
│   │   ├── progress/         # Haftalık/aylık ilerleme ve seri özeti
│   │   └── shop/             # Kedi aksesuar kataloğu ve satın alma
│   └── test/                 # Jest E2E testleri
│
├── web/                      # Statik tanıtım sitesi ve yasal sayfalar (index, privacy, terms, delete-account, 404)
├── deploy/                   # Canlı sunucu bootstrap, Caddy şablonu, deploy, yedekleme ve smoke-test.mjs
├── store/                    # Google Play mağaza listeleri, veri güvenliği ve yayın kontrol listesi
├── LAUNCH.md                 # Adım adım canlıya alma (lansman) kontrol listesi
└── README.md
```

---

# 🚀 Yerel Geliştirme Kurulumu

## Gereksinimler

* Node.js (v22 önerilir) ve npm
* PostgreSQL (yerel geliştirme veritabanı için; canlı uyumluluk için PostgreSQL 14+ uyumlu şema kullanılır)
* Expo Go (mağazadaki sürüm — **SDK 58** destekler)

> **Expo SDK politikası:** Proje, App Store ve Google Play'deki güncel Expo Go sürümünün
> desteklediği SDK'yı izler (şu an **SDK 58**; 2026-12-06'da proje sahibi onayıyla
> yükseltilmiştir). Mağazadaki Expo Go'nun desteklediğinden yeni bir SDK'ya geçmeden önce
> proje sahibine danışılmalıdır. Detaylı politika: [mobile/AGENTS.md](mobile/AGENTS.md).

## 1. Yerel PostgreSQL Veritabanını Hazırlayın

Yerel PostgreSQL sunucunuzda bir geliştirme veritabanı oluşturun (ör. `habitpaw_dev`):

```bash
createdb habitpaw_dev
```

## 2. Backend'i Kurun ve Başlatın

```bash
cd backend
npm ci
npx prisma generate
```

[backend/.env.example](backend/.env.example) dosyasını `backend/.env` olarak kopyalayıp değerleri ayarlayın, ardından veritabanı migration'larını uygulayıp geliştirme sunucusunu başlatın:

```bash
npx prisma migrate deploy
npm run start:dev
```

Servis `http://localhost:3000/api` adresinde açılır. `SWAGGER_ENABLED=true` ise Swagger arayüzü:
`http://localhost:3000/api/docs`

> `npm ci` sonrası `npx prisma generate` çalıştırmayı atlamayın. Aksi hâlde Prisma
> client şemadan üretilmez ve derleme şema tiplerinde hata verir.

## 3. Mobil Uygulamayı Kurun ve Başlatın

Ayrı bir terminalde:

```bash
cd mobile
npm install
```

[mobile/.env.example](mobile/.env.example) dosyasını `mobile/.env` olarak kopyalayıp temel `EXPO_PUBLIC_API_BASE_URL` değerini ayarlayın.

> **Önemli (SDK 58 `expo/virtual/env` önceliği):** Geliştirme modunda (Expo Go) `EXPO_PUBLIC_*` değişkenleri `.env` dosyalarından okunur ve kabuktan verilen ortam değişkenini **ezer** (öncelik sırası: `.env < .env.development < .env.local < .env.development.local`). Farklı bir backend'e (ör. emülatör için `http://10.0.2.2:3000/api`, iPhone/fiziksel cihaz için bilgisayarın yerel ağ IP'si `http://<LAN-IP>:3000/api`) bağlanmak için `EXPO_PUBLIC_API_BASE_URL` değerini Git'e girmeyen `mobile/.env.development.local` dosyasına yazın. Sürüm derlemesi (`mobile/scripts/build-android-release.sh` içindeki `API_URL`) `.env.development.local` dosyasından etkilenmez.

Başlatmak için:

```bash
npx expo start
```

| Ortam | `EXPO_PUBLIC_API_BASE_URL` |
|---|---|
| Android emülatör | `http://10.0.2.2:3000/api` |
| iOS simülatör | `http://localhost:3000/api` |
| iPhone / Fiziksel cihaz + Expo Go | `http://<LAN-IP>:3000/api` |
| Canlı sunucu (önerilen HTTPS) | `https://habitpaw.harmony.engineer/api` |
| Canlı sunucu (geçici IP) | `http://92.5.114.10/api` |

### iPhone'da Expo Go ile Test

* Telefon ve bilgisayar **aynı Wi-Fi ağında** olmalıdır.
* Yerel backend'e bağlanmak için `mobile/.env.development.local` dosyasına `EXPO_PUBLIC_API_BASE_URL=http://<LAN-IP>:3000/api` yazın.
* Bilgisayarda `ufw` kullanılıyorsa Metro (`8081`) ve backend (`3000`) portları için yerel ağa izin verin:
  ```bash
  sudo ufw allow from <ağ>/<maske> to any port 8081,3000 proto tcp
  ```
* Geliştirme sunucusunu başlatın:
  ```bash
  cd mobile && npx expo start
  ```
* iPhone'daki Expo Go ile terminaldeki QR kodu okutun veya `exp://<LAN-IP>:8081` bağlantısını açın.
* Alışkanlık hatırlatma bildirimleri Expo Go'da tasarım gereği kapalıdır; bildirimler sürüm derlemesinde çalışır.

---

# 🔧 Ortam Değişkenleri

## `mobile/.env`

Şablon: [mobile/.env.example](mobile/.env.example) (yalnızca tek değişken):

```env
EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:3000/api
```

`EXPO_PUBLIC_*` değişkenleri bundle'a derleme anında gömülür. Geliştirme modunda `.env.development.local` en yüksek önceliğe sahiptir (`.env < .env.development < .env.local < .env.development.local`) ve kabuk değişkenini ezer; sürüm derlemesi (`build-android-release.sh` ile verilen `API_URL`) bundan etkilenmez. Değiştirdikten sonra Metro'yu `npx expo start --clear` ile yeniden başlatın. LLM API anahtarları `.env` içine **yazılmaz**.

## `backend/.env`

Tam şablon: [backend/.env.example](backend/.env.example).

| Değişken | Zorunlu | Varsayılan | Açıklama |
|---|---|---|---|
| `NODE_ENV` | Evet | — | `production` / `development` / `test` |
| `HOST` | Hayır | `0.0.0.0` | Canlıda `127.0.0.1` |
| `PORT` | Hayır | `3000` | Canlıda `3002` |
| `DATABASE_URL` | Evet | — | PostgreSQL bağlantı dizesi (`connection_limit=5` önerilir) |
| `JWT_SECRET` | Evet | — | En az 32 karakter |
| `JWT_ACCESS_TTL` | Hayır | `15m` | Access token ömrü |
| `JWT_REFRESH_TTL_DAYS` | Hayır | `30` | Refresh token ömrü (gün) |
| `AUTH_THROTTLE_LIMIT` | Hayır | `10` | `register`/`login`/`refresh` için IP başına istek limiti |
| `AUTH_THROTTLE_TTL_MS` | Hayır | `60000` | Auth hız sınırlama penceresi (ms) |
| `AI_THROTTLE_LIMIT` | Hayır | `5` | AI öneri isteği limiti |
| `AI_THROTTLE_TTL_MS` | Hayır | `3600000` | AI hız sınırlama penceresi (ms) |
| `LLM_TIMEOUT_MS` | Hayır | `35000` | Sağlayıcı zaman aşımı (ms) |
| `LLM_ALLOW_PRIVATE_BASE_URL` | Hayır | `false` | Yalnızca geliştirme için: özel URL'lerde `http://` ve yerel IP izni |
| `SWAGGER_ENABLED` | Hayır | `false` | Swagger (`/api/docs`) arayüzünü açar |
| `CORS_ORIGINS` | Hayır | `""` | Virgülle ayrılmış izinli CORS origin listesi (canlıda GitHub Pages için `https://semi-bicer.github.io`) |
| `PERF_LOG` | Hayır | `false` | İstek ve Prisma sorgu süre logları |
| `ACCESS_LOG` | Hayır | `production`'da `true` | İstek kimlikli HTTP erişim logları |
| `LOG_FORMAT` | Hayır | `text` | Log biçimi (`text` \| `json`) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Opsiyonel | — | Şifre sıfırlama e-postaları için SMTP ayarları (`production`'da `SMTP_HOST` varsa `MAIL_FROM` zorunludur) |
| `MIN_APP_VERSION`, `LATEST_APP_VERSION`, `APP_UPDATE_URL`, `MAINTENANCE_MODE`, `MAINTENANCE_MESSAGE` | Hayır | `1.0.0` / `false` | `GET /api/app-config` sürüm ve bakım modu yanıtı |

---

# 🧪 Testler ve Doğrulama

```bash
# Backend birim testleri
cd backend && npm test

# Backend uçtan uca (E2E) testleri (test PostgreSQL bağlantısı gerekir)
cd backend && npm run test:e2e

# Uçtan uca canlı/yerel API duman testi (sıfır harici bağımlılık, Node 20+)
node deploy/smoke-test.mjs http://127.0.0.1:3000/api
```

---

# 📦 Android Sürüm Derlemesi

Lansman derleme betiği (`mobile/scripts/build-android-release.sh`) JDK 17 ve Android SDK kullanarak imzalı APK ve Google Play AAB üretir. İmza anahtarı `~/.habitpaw-release/upload.jks` konumunda oluşturulur/yeniden kullanılır.

```bash
# Üretim derlemesi (tüm ABI'ler: imzalı APK + Google Play AAB)
API_URL=https://habitpaw.harmony.engineer/api bash mobile/scripts/build-android-release.sh

# Hızlı tek-ABI üretim APK'sı (ör. GitHub Releases ile dağıtım için arm64-v8a)
ABI=arm64-v8a API_URL=https://habitpaw.harmony.engineer/api bash mobile/scripts/build-android-release.sh

# Yerel Android emülatörü için HTTP cleartext izinli test derlemesi
HABITPAW_ALLOW_CLEARTEXT=1 API_URL=http://10.0.2.2:3000/api bash mobile/scripts/build-android-release.sh
```

## 🔄 Güncelleme yayınlama (EAS Update)

Yerel derlemelerde kanal adı (`updates.requestHeaders["expo-channel-name"]`) derleme sırasında gömülür (`production` varsayılan; `HABITPAW_ALLOW_CLEARTEXT=1` için `localtest`; `UPDATE_CHANNEL` ile geçersiz kılınabilir).

```bash
# Preview kanalı (test ekibi APK'sı ve iPhone Expo Go önizlemesi için)
cd mobile && npm run update:preview -- "Kısa açıklama"

# Production kanalı (canlı APK ve Google Play kullanıcıları için)
cd mobile && npm run update:production -- "Kısa açıklama"

# Preview kanalına bağlı APK derlemek için:
UPDATE_CHANNEL=preview ABI=arm64-v8a API_URL=https://habitpaw.harmony.engineer/api bash mobile/scripts/build-android-release.sh
```

* **Çift yayın (APK + Expo Go):** Her `update:*` yayını `mobile/scripts/publish-update.sh` üzerinden iki güncelleme gönderir: önce kurulu APK/AAB derlemeleri için `runtimeVersion` (`appVersion`, ör. `1.0.0`) ile, ardından `HABITPAW_EXPO_GO_UPDATE=1` ile `runtimeVersion` değeri `exposdk:58.0.0` (mevcut Expo ana sürümü) olarak ayarlanarak (`" (Expo Go)"` sonekiyle) Expo Go için.
* **Kanallar:** `production` (canlı sürüm), `preview` (test / Expo Go önizleme), `development` (dev client), `localtest` (yerel HTTP test derlemeleri — OTA almaz). `publish-update.sh` yerel `.env` dosyalarını devre dışı bırakıp (`EXPO_NO_DOTENV=1`) pakete `https://habitpaw.harmony.engineer/api` adresini gömer; ayrıca yavaş ağlarda `api.expo.dev` zaman aşımını önlemek için `NODE_OPTIONS`'a `--no-network-family-autoselection --dns-result-order=ipv4first` bayraklarını ekler.
* **`runtimeVersion` (`appVersion`):** APK/AAB OTA güncellemeleri yalnızca aynı `expo.version` değerine sahip kurulumlara uygulanır. `mobile/app.json` içindeki `version` değiştiğinde veya yeni native modül/izin eklendiğinde yeni APK/AAB kurulmalıdır.
* **iPhone'da Expo Go ile önizleme:** `update:preview` yayınlandıktan sonra bilgisayarda Metro açık olmadan `expo.dev` proje panelindeki (`@semibicer/habitpaw`) **Preview** güncellemesinin QR kodunu veya doğrudan `exp://u.expo.dev/bfc7aabe-5ee5-4819-a98a-0f48150a7b36/channel/01a25025-bc2d-719d-8e7c-f84019925049` bağlantısını iPhone'daki Expo Go uygulamasıyla açabilirsiniz.

---

# 🚢 Canlıya Alma (Production) ve Güvenlik Notları

Canlı backend Ubuntu 22.04 sunucuda (`92.5.114.10`, `https://habitpaw.harmony.engineer/api`) PostgreSQL 14, PM2 (`habitpaw-backend`, port `3002`) ve Caddy 2 (otomatik HTTPS + `/api/*` proxy) üzerinde çalışır; statik web sitesi GitHub Pages (`https://semi-bicer.github.io/HabitPaw`) ve Android APK GitHub Releases üzerinde yayınlanır.

* Sunucu kurulumu, DNS/HTTPS, GitHub Pages yayını, rollback ve yedekleme ayrıntıları için: [deploy/README.md](deploy/README.md)
* Adım adım lansman kontrol listesi için: [LAUNCH.md](LAUNCH.md)
* Google Play mağaza paketi ve yayın adımları için: [store/README.md](store/README.md)

**Güvenlik Notları:**
* LLM API anahtarları yalnızca mobil cihazdaki `expo-secure-store` içinde tutulur; backend veritabanına ve loglara yazılmaz.
* Parolalar `node:crypto` `scrypt` ile özetlenir; `.env` dosyaları, veritabanı yedekleri ve `~/.habitpaw-release/` imza anahtarları asla Git deposuna eklenmez.
* Canlı mobil derlemeler yalnızca HTTPS (`https://habitpaw.harmony.engineer/api`) uç noktasıyla yapılmalıdır.

---

# 🚧 Gelecekte Eklenecek Özellikler

* iOS (App Store) yayını
* İngilizce uygulama içi yerelleştirme
* Sunucu tabanlı anlık (push) bildirimleri
* Yapay zekâ koçu sohbet geçmişi ve gelişmiş öneri akışı

---

# 👥 Takım

### Takım Adı

**Mavi**

### Takım Lideri

* Evla Yorulmaz

### Takım Üyeleri

* Evla Yorulmaz
* Semih Biçer
* Beyza

### Mentör

* Alper Sarı

---

# 📄 Lisans

Bu proje eğitim ve geliştirme amacıyla hazırlanmıştır.

---

## 🐾 Küçük alışkanlıklar, büyük değişimler.
