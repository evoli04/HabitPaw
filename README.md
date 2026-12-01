# 🐾 HabitPaw

**React Native (Expo) • NestJS • Prisma • PostgreSQL • BYOK AI**

HabitPaw, kullanıcıların günlük alışkanlıklarını takip etmelerini, sürdürülebilir rutinler oluşturmalarını ve motivasyonlarını artırmalarını sağlayan yapay zekâ destekli bir mobil alışkanlık takip uygulamasıdır.

Uygulamada bulunan sanal kedi karakteri, kullanıcının günlük alışkanlıklarını tamamlama durumuna göre farklı ruh halleri sergileyerek alışkanlık kazanma sürecini daha eğlenceli ve motive edici hale getirir.

---

# 🌟 Özellikler

## 🤖 Yapay Zekâ Destekli Alışkanlık Önerileri (BYOK)

* **Kendi Anahtarını Getir (BYOK) mimarisi:** Sunucu hiçbir LLM API anahtarı saklamaz.
* Kullanıcılar mobil uygulamadaki **Yapay Zeka Ayarları** ekranından kendi sağlayıcı ve API anahtarlarını girer; anahtar yalnızca cihazda (`expo-secure-store`) saklanır ve AI önerisi istendiğinde seçilen sağlayıcıya iletilmek üzere backend üzerinden gönderilir.
* Desteklenen sağlayıcılar:
  * **Google Gemini**
  * **OpenAI**
  * **Anthropic Claude**
  * **OpenAI uyumlu özel uç noktalar** (OpenRouter, Groq, DeepSeek, Mistral vb.)
* Kullanıcı hedeflerine uygun günlük görev ve akıllı öneri sistemi

## 📝 Alışkanlık Yönetimi

* Alışkanlık oluşturma
* Alışkanlık düzenleme ve silme
* Günlük alışkanlık takibi
* Tamamlanan alışkanlıkların görüntülenmesi
* İlerleme takibi

## 🐱 Sanal Kedi Sistemi

* Kullanıcıya eşlik eden sanal kedi
* Tamamlanan alışkanlıklara göre değişen ruh halleri
* Oyunlaştırılmış kullanıcı deneyimi
* Motivasyonu artıran görsel geri bildirimler

## 📊 İstatistikler

* Günlük ilerleme
* Haftalık ve aylık istatistikler
* Tamamlanan alışkanlık oranı
* Seri (Streak) takibi *(Planlanıyor)*

## 👤 Kullanıcı Yönetimi

* E-posta ve parola ile kayıt olma ve giriş yapma (self-hosted JWT + dönen refresh token)
* Kullanıcı profili
* Güvenli oturum yönetimi (`scrypt` parola özeti, token yenileme ve çıkış)

---

# 🛠 Kullanılan Teknolojiler

## Frontend

* React Native 0.81
* Expo SDK 54 *(sabitlenmiştir — aşağıdaki nota bakın)*
* `expo-secure-store` (token ve BYOK anahtar saklama)

## Backend

* NestJS
* Prisma ORM
* Self-hosted JWT kimlik doğrulaması (`@nestjs/jwt`, `passport-jwt`, `node:crypto` `scrypt`)

## Veritabanı

* PostgreSQL (geliştirmede yerel PostgreSQL; canlı sunucuda PostgreSQL 14)

## Yapay Zekâ (BYOK)

* Google Gemini (`@google/genai`)
* OpenAI ve OpenAI uyumlu uç noktalar (`openai`)
* Anthropic Claude (`@anthropic-ai/sdk`)

## Geliştirme Araçları

* Git
* GitHub
* Figma
* VS Code

---

# 🚀 Yerel Geliştirme Kurulumu

## Gereksinimler

* Node.js (v22 önerilir) ve npm
* PostgreSQL (yerel geliştirme veritabanı için; canlı uyumluluk için PostgreSQL 14+ uyumlu şema kullanılır)
* Expo Go (mağazadaki sürüm — **SDK 54** destekler)

> **Expo SDK sürümü sabittir.** Proje SDK 54'te tutulur, yükseltilmemelidir.
> App Store ve Play Store'daki Expo Go SDK 54'te takılıdır; SDK 55+ için Expo Go
> mağazalarda yoktur ve fiziksel iPhone'da çalıştırmak ücretli Apple Developer
> üyeliği ister. Detaylı gerekçe: `mobile/AGENTS.md`.

## Projeyi Klonlayın

```bash
git clone https://github.com/kullaniciadi/habitpaw.git
cd habitpaw
```

Repo iki ana uygulamadan (`mobile/` ve `backend/`) ve canlıya alma betiklerinden (`deploy/`) oluşur.
`mobile/` ve `backend/` kendi `package.json` ve `.env` dosyalarına sahiptir; ayrı ayrı kurulur ve çalıştırılır.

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

`backend/.env` dosyasını oluşturun (örnek değerler aşağıdaki **Ortam Değişkenleri** bölümündedir), ardından veritabanı migration'larını uygulayıp geliştirme sunucusunu başlatın:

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

`mobile/.env.example` dosyasını `mobile/.env` olarak kopyalayıp `EXPO_PUBLIC_API_BASE_URL` değerini ayarlayın, ardından başlatın:

```bash
npx expo start
```

Çıkan QR kodu telefondaki Expo Go ile okutun. Telefon ve bilgisayar aynı Wi-Fi
ağında olmalıdır.

Fiziksel cihazdan test ederken `mobile/.env` içindeki `EXPO_PUBLIC_API_BASE_URL`
değeri `localhost` değil, bilgisayarın **yerel ağ IP adresi** olmalıdır
(örn. `http://192.168.1.175:3000/api`). Windows kullanıyorsanız güvenlik
duvarında `3000` ve `8081` portlarına gelen bağlantılara izin vermeniz gerekir.

| Ortam | `EXPO_PUBLIC_API_BASE_URL` |
|---|---|
| Fiziksel cihaz + Expo Go | `http://<BILGISAYAR_IP>:3000/api` |
| Android emülatör | `http://10.0.2.2:3000/api` |
| iOS simülatör | `http://localhost:3000/api` |
| Canlı sunucu | `http://92.5.114.10/api` |

---

# 📱 Planlanan Ekranlar

* Karşılama
* Giriş Yap
* Kayıt Ol
* Ana Sayfa
* Alışkanlık Ekle
* Alışkanlık Detayı
* Takvim
* İstatistikler
* Sanal Kedi
* Profil
* Ayarlar
* Yapay Zeka Ayarları (BYOK sağlayıcı ve API anahtarı yapılandırması)

---

# 📂 Proje Yapısı

```text
habitpaw/
│
├── mobile/                   # Expo / React Native uygulaması
│   ├── assets/
│   ├── src/
│   │   ├── components/
│   │   ├── screens/
│   │   ├── navigation/
│   │   ├── services/
│   │   ├── contexts/
│   │   ├── hooks/
│   │   ├── utils/
│   │   ├── constants/
│   │   └── theme/
│   ├── App.js
│   └── package.json
│
├── backend/                  # NestJS API
│   ├── prisma/
│   │   ├── migrations/
│   │   └── schema.prisma
│   ├── src/
│   │   ├── ai/               # BYOK LLM adaptörleri (Gemini, OpenAI, Anthropic, OpenAI uyumlu)
│   │   ├── auth/             # Self-hosted JWT + refresh token + scrypt kimlik doğrulama
│   │   ├── habits/
│   │   ├── prisma/
│   │   ├── common/
│   │   └── config/
│   ├── docs/
│   └── package.json
│
├── deploy/                   # Canlı sunucu kurulum ve deploy betikleri (PM2, Caddy, Postgres)
│   ├── caddy/
│   ├── deploy.sh
│   ├── server-bootstrap.sh
│   ├── ecosystem.config.cjs
│   └── README.md
│
├── .env.example              # Kök dizindeki yerel prototip betikleri için örnek env
└── README.md
```

---

# 🔧 Ortam Değişkenleri

## `mobile/.env`

Şablon: `mobile/.env.example` (yalnızca tek değişken):

```env
EXPO_PUBLIC_API_BASE_URL=http://<BILGISAYAR_IP>:3000/api
```

`EXPO_PUBLIC_*` değişkenleri bundle'a derleme anında gömülür. Değiştirdikten
sonra Metro'yu `npx expo start --clear` ile yeniden başlatın.

LLM API anahtarları `.env` içine **yazılmaz** — kullanıcılar kendi anahtarlarını uygulama içi **Yapay Zeka Ayarları** ekranından girer.

## `backend/.env`

Şablon: `backend/.env.example`. Yerel geliştirme için örnek:

```env
NODE_ENV=development
HOST=0.0.0.0
PORT=3000
DATABASE_URL=postgresql://<kullanici>@localhost:5432/habitpaw_dev?schema=public
JWT_SECRET=yerel-gelistirme-icin-en-az-32-karakterli-gizli-anahtar
JWT_ACCESS_TTL=15m
JWT_REFRESH_TTL_DAYS=30
AUTH_THROTTLE_LIMIT=10
AUTH_THROTTLE_TTL_MS=60000
AI_THROTTLE_LIMIT=5
AI_THROTTLE_TTL_MS=3600000
LLM_TIMEOUT_MS=35000
LLM_ALLOW_PRIVATE_BASE_URL=false
SWAGGER_ENABLED=true
PERF_LOG=false
```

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
| `LLM_TIMEOUT_MS` | Hayır | `35000` | Sağlayıcı zaman aşımı (mobil istemcinin 45 sn sınırının altında) |
| `LLM_ALLOW_PRIVATE_BASE_URL` | Hayır | `false` | Yalnızca geliştirme için: OpenAI uyumlu özel URL'lerde `http://` ve yerel IP'lere izin verir |
| `SWAGGER_ENABLED` | Hayır | `false` | Swagger (`/api/docs`) arayüzünü açar |
| `PERF_LOG` | Hayır | `false` | İstek süre loglamasını açar |

---

# 🚢 Canlıya Alma (Production)

Canlı backend Ubuntu 22.04 sunucuda (`92.5.114.10`) yerel PostgreSQL 14, PM2 (`habitpaw-backend`, port `3002`) ve Caddy reverse proxy (`http://92.5.114.10/api`) üzerinde çalışır.

İlk kurulum (`./deploy/deploy.sh --bootstrap`), düzenli deploy (`./deploy/deploy.sh`), rollback, log inceleme, domain/HTTPS geçişi ve veritabanı yedekleme adımları için [deploy/README.md](deploy/README.md) kılavuzuna bakın.

---

# 🎯 Projenin Amacı

HabitPaw, kullanıcıların küçük ama düzenli alışkanlıklar kazanmasını eğlenceli hale getirmeyi amaçlamaktadır.

Yapay zekâ destekli öneriler ve sanal kedi sistemi sayesinde kullanıcıların motivasyonunun artırılması ve alışkanlıklarını sürdürülebilir hale getirmesi hedeflenmektedir.

---

# 🚧 Gelecekte Eklenecek Özellikler

* Bildirim Sistemi
* Rozet ve Başarı Sistemi
* Seri (Streak) Takibi
* Karanlık Mod
* Çoklu Dil Desteği
* Ruh Hali Takibi
* AI Yaşam Koçu
* Bulut Senkronizasyonu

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
