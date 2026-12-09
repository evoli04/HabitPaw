# HabitPaw Lansman Kontrol Listesi (`LAUNCH.md`)

Bu belge, HabitPaw'ın geliştirme ortamından canlı yayına (`https://semi-bicer.github.io/HabitPaw` web + `https://habitpaw.harmony.engineer/api` backend + Google Play Store) geçişi için uygulanacak sıralı lansman adımlarını ve kopyala-yapıştır komutlarını içerir.

> **Önemli — Sunucu Paylaşımı:** `92.5.114.10` sunucusunda Harmony projesine ait servisler de çalışmaktadır. Sunucuda hiçbir zaman `pm2 stop/restart/delete all` çalıştırmayın; yalnızca `habitpaw-backend` hedefleyin. Ayrıntılar: [deploy/README.md](deploy/README.md).

---

## 1. DNS Kaydını Ayarlama (`habitpaw.harmony.engineer`)
**Neden:** Caddy'nin Let's Encrypt ACME doğrulamasını geçip otomatik HTTPS sertifikası alabilmesi için API alt alan adının doğrudan sunucu IP'sine işaret etmesi gerekir. Yeni alan adı satın almaya gerek yoktur.

- [x] `harmony.engineer` DNS panelinde aşağıdaki **A** kaydını oluşturun:
  - `habitpaw` (`habitpaw.harmony.engineer`) → `92.5.114.10`
- [x] **Cloudflare kullanıyorsanız:** İlk sertifika alınana kadar kaydı **"DNS only" (gri bulut)** olarak bırakın; aksi hâlde Cloudflare proxy'si Caddy'nin ilk sertifika doğrulamasını bozabilir. *(Uygulanmadı: DNS name.com'da, Cloudflare yok.)*
- [x] Yayılımı doğrulayın:
  ```bash
  dig +short A habitpaw.harmony.engineer
  ```

---

## 2. Destek E-postası Yönlendirmesi ve SMTP Kurulumu
**Neden:** Yasal sayfalarda, hesap silme sayfasında ve mağaza listesinde yer alan `habitpaw@harmony.engineer` adresine gelen kullanıcı taleplerini almak ve `POST /api/auth/forgot-password` akışında 6 haneli sıfırlama kodlarını göndermek için e-posta altyapısı şarttır.

- [ ] **Gelen destek e-postası (`habitpaw@harmony.engineer`):** `harmony.engineer` DNS / **Email Routing** paneli üzerinden `habitpaw@harmony.engineer` adresini kendi e-postanıza yönlendirin.
- [ ] **Giden SMTP sağlayıcısı (şifre sıfırlama):** **Resend** veya **Brevo** hesabı açıp `harmony.engineer` alan adı için **SPF** ve **DKIM** kayıtlarının doğrulandığını kontrol edin (doğrulama tamamlanmadan gönderilen kodlar spam'e düşebilir).
- [ ] Sunucudaki `/home/ubuntu/HabitPaw/backend/.env` dosyasına (şablon: [backend/.env.example](backend/.env.example)) SMTP bilgilerini elle ekleyin:
  ```env
  SMTP_HOST=smtp.resend.com
  SMTP_PORT=465
  SMTP_SECURE=true
  SMTP_USER=resend
  SMTP_PASS=<saglayicidan-alinan-smtp-parolasi>
  MAIL_FROM="HabitPaw <noreply@harmony.engineer>"
  ```
  *(Not: `NODE_ENV=production` iken `SMTP_HOST` tanımlıysa `MAIL_FROM` zorunludur.)*

---

## 3. Sunucuyu Başlatma (`--bootstrap`) ve `.env` (`CORS_ORIGINS`) Ayarları
**Neden:** Caddy HTTPS yapılandırmasını `habitpaw.harmony.engineer` için devreye almak, backend'i çalıştırmak ve GitHub Pages'teki hesap silme formunun API'ye CORS isteği atabilmesini sağlamak gerekir.

- [x] Önce planı kuru çalıştırarak kontrol edin:
  ```bash
  ./deploy/deploy.sh --dry-run --bootstrap --domains "habitpaw.harmony.engineer"
  ```
- [x] Sunucuda bootstrap + backend kurulumunu çalıştırın:
  ```bash
  ./deploy/deploy.sh --bootstrap --domains "habitpaw.harmony.engineer"
  ```
  *(Not: İsteğe bağlı olarak VPS üzerinde de statik ayna tutmak isterseniz `--web` ve `--apk` bayraklarını ekleyebilirsiniz; kanonik web sitesi GitHub Pages üzerindedir.)*
- [x] Sunucudaki `/home/ubuntu/HabitPaw/backend/.env` dosyasında `CORS_ORIGINS` ve üretim ayarlarının tanımlı olduğunu doğrulayın (yalnızca origin, sonda yol veya `/` yok):
  ```env
  NODE_ENV=production
  HOST=127.0.0.1
  PORT=3002
  LOG_FORMAT=json
  CORS_ORIGINS=https://semi-bicer.github.io
  MIN_APP_VERSION=1.0.0
  LATEST_APP_VERSION=1.0.0
  APP_UPDATE_URL=https://semi-bicer.github.io/HabitPaw/#indir
  MAINTENANCE_MODE=false
  MAINTENANCE_MESSAGE=
  ```
- [x] `.env` düzenlemesi sonrası yalnızca HabitPaw sürecini yenileyin:
  ```bash
  ssh -i ~/.ssh/ssh-key-2026-06-12.key -o IdentitiesOnly=yes ubuntu@92.5.114.10
  source ~/.nvm/nvm.sh
  pm2 reload habitpaw-backend --update-env
  ```

---

## 4. Web Sitesi ve APK Yayını (`deploy/publish-pages.sh`)
**Neden:** `web/` statik sitesi `Semi-Bicer/HabitPaw` deposunun yetim `gh-pages` dalından GitHub Pages üzerinden, Android APK ise GitHub Releases üzerinden sunulur. Depodaki `main` dalına dokunulmaz.

- [ ] Önce `https://habitpaw.harmony.engineer/api` hedefiyle üretim APK'sını üretin:
  ```bash
  ABI=arm64-v8a API_URL=https://habitpaw.harmony.engineer/api bash mobile/scripts/build-android-release.sh
  ```
- [ ] Kuru çalıştırma ile yayın planını kontrol edin (ağa yazmaz):
  ```bash
  bash deploy/publish-pages.sh --dry-run --apk mobile/build-output/habitpaw-1.0.0-1-prod-arm64.apk
  ```
- [ ] Web sitesini (`gh-pages`) ve APK'yı (`habitpaw-android.apk`) yayınlayın:
  ```bash
  bash deploy/publish-pages.sh --apk mobile/build-output/habitpaw-1.0.0-1-prod-arm64.apk
  ```
- [ ] Yayınlanan sayfaların ve APK indirme bağlantısının HTTP 200 döndüğünü doğrulayın:
  ```bash
  curl -fsSI https://semi-bicer.github.io/HabitPaw/
  curl -fsSI https://semi-bicer.github.io/HabitPaw/privacy.html
  curl -fsSI https://semi-bicer.github.io/HabitPaw/terms.html
  curl -fsSI https://semi-bicer.github.io/HabitPaw/delete-account.html
  curl -fsSI https://github.com/Semi-Bicer/HabitPaw/releases/latest/download/habitpaw-android.apk
  ```

---

## 5. Canlı API Duman Testi
**Neden:** Kayıt, giriş, alışkanlık tamamlama, ödül/mağaza, token yenileme rotasyonu, dışa aktarma ve hesap silme akışlarının canlı HTTPS uç noktasında uçtan uca çalıştığını doğrulamak gerekir.

- [ ] Duman testini çalıştırın ([deploy/smoke-test.mjs](deploy/smoke-test.mjs)):
  ```bash
  node deploy/smoke-test.mjs https://habitpaw.harmony.engineer/api
  ```

---

## 6. Play / App Store Formlarına Girilecek Adresler Tablosu

| Alan | Değer |
|---|---|
| Web sitesi | `https://semi-bicer.github.io/HabitPaw` |
| Gizlilik politikası URL | `https://semi-bicer.github.io/HabitPaw/privacy.html` |
| Kullanım koşulları URL | `https://semi-bicer.github.io/HabitPaw/terms.html` |
| Hesap silme URL | `https://semi-bicer.github.io/HabitPaw/delete-account.html` |
| Destek / iletişim e-postası | `habitpaw@harmony.engineer` |
| Canlı API (`EXPO_PUBLIC_API_BASE_URL`) | `https://habitpaw.harmony.engineer/api` |
| Doğrudan APK indirme | `https://github.com/Semi-Bicer/HabitPaw/releases/latest/download/habitpaw-android.apk` |

---

## 7. Android İmza Anahtarı Yedeği (`~/.habitpaw-release/`)
**Neden:** Play App Signing yükleme anahtarı (`upload.jks`) kaybedilirse Google Play Console'da destek ekibi üzerinden anahtar sıfırlama süreci yürütülmeden yeni sürüm yüklenemez.

- [ ] `~/.habitpaw-release/upload.jks` ve `~/.habitpaw-release/keystore.properties` dosyalarını **en az iki güvenli, şifreli ortama** (ör. parola yöneticisi eki + şifreli çevrimdışı disk) yedekleyin:
  ```bash
  tar -C "$HOME" -czf habitpaw-release-backup.tar.gz .habitpaw-release
  gpg --symmetric --cipher-algo AES256 habitpaw-release-backup.tar.gz
  rm -f habitpaw-release-backup.tar.gz
  ```
- [ ] Yedek dosyasını asla Git deposuna eklemeyin.

---

## 8. Mobil Yapılandırma ve Sürüm Yükseltme Kuralı
**Neden:** Üretim derlemelerinin yalnızca HTTPS uç noktasına bağlanması ve her Play Console yüklemesinde Android `versionCode` değerinin benzersiz biçimde artması zorunludur.

- [ ] `mobile/.env` dosyasını (`mobile/.env.example` şablonuna uygun olarak) canlı HTTPS adresine ayarlayın:
  ```env
  EXPO_PUBLIC_API_BASE_URL=https://habitpaw.harmony.engineer/api
  ```
- [ ] **Sürüm yükseltme kuralı:** Her yeni mağaza veya APK yayınında `mobile/app.json` içindeki şu iki alanı mutlaka güncelleyin:
  - `expo.version` (semantik sürüm, ör. `"1.0.0"` → `"1.0.1"`)
  - `expo.android.versionCode` (her yüklemede en az +1 artan tam sayı, ör. `1` → `2`)
- [ ] Yeni tam üretim APK + Play Store AAB derlemesini çalıştırın (`mobile/scripts/build-android-release.sh`):
  ```bash
  API_URL=https://habitpaw.harmony.engineer/api bash mobile/scripts/build-android-release.sh
  ```
  Üretilen `mobile/build-output/*.aab` paketini Play Console'a yükleyin.
- [x] **OTA güncelleme yayınlama (EAS Update):** Native değişiklik veya `expo.version` artışı olmadan yalnızca JS/varlık güncellemelerini yayınlamak için (yeni native sürümde `runtimeVersion` politikası `appVersion` olduğu için yeni APK/AAB gerekir):
  ```bash
  cd mobile && npm run update:preview -- --message "Kısa güncelleme notu"
  cd mobile && npm run update:production -- --message "Kısa güncelleme notu"
  ```

---

## 9. Google Play Yayın Adımları
**Neden:** Google Play kişisel hesap politikaları (kapalı test kuralı) ve inceleme ekibi gereksinimleri eksiksiz karşılanmadan üretim yayını onaylanmaz.

- [ ] Ayrıntılı kontrol listesi için [store/README.md](store/README.md) kılavuzunu izleyin:
  1. Google Play Console geliştirici hesabını açın (**25 USD** tek seferlik ücret) ve kimlik doğrulamasını tamamlayın.
  2. Dahili test kanalına `mobile/build-output/*.aab` paketini yükleyip Play App Signing'i etkinleştirin.
  3. Kişisel hesaplar için **Kapalı Test** kanalında **en az 12 test kullanıcısının 14 gün boyunca kesintisiz** katılımını tamamlayın.
  4. [store/play/app-access.md](store/play/app-access.md) içindeki `<REVIEW_EMAIL>` ve `<REVIEW_PASSWORD>` yer tutucuları için canlı sistemde kalıcı bir inceleme hesabı oluşturup Play Console **Uygulama erişimi** formuna girin.
  5. [store/play/listing-tr.md](store/play/listing-tr.md), [store/play/listing-en.md](store/play/listing-en.md), [store/play/data-safety.md](store/play/data-safety.md), [store/play/content-rating.md](store/play/content-rating.md) ve `store/play/` görsellerini (+ `store/play/screenshots/` ekran görüntülerini) yükleyin.

---

## 10. Yasal Güncellemeler ve VERBİS Kontrolü
**Neden:** KVKK m.10 aydınlatma yükümlülüğü kapsamında kullanıcıların gerçek veri sorumlusu kimliğini ve iletişim adresini görmesi gerekir.

- [ ] [web/privacy.html](web/privacy.html) içindeki `<!-- LANSMAN ÖNCESİ: veri sorumlusunun resmi adı/unvanı ve adresi yazılmalı -->` HTML yorumunu bularak veri sorumlusunun resmi adını/unvanını ve açık adresini metne ekleyin; ardından `bash deploy/publish-pages.sh` ile güncelleyin.
- [ ] **VERBİS (Veri Sorumluları Sicil Bilgi Sistemi) kontrolü:** Yıllık çalışan sayısı 50'den az ve yıllık mali bilanço toplamı 100 milyon TL'den az olan, ayrıca ana faaliyet konusu özel nitelikli kişisel veri işleme olmayan veri sorumluları Kişisel Verileri Koruma Kurulu istisnası kapsamındadır. Güncel eşiklerin ve muafiyet şartlarının projeniz/tüzel kişiliğiniz için geçerli olup olmadığını kontrol edin. *(Bu madde bilgilendirme amaçlıdır ve hukuki tavsiye niteliği taşımaz.)*

---

## 11. Geçiş Dönemi IP Bloğunun Kaldırılması (`92.5.114.10`)
**Neden:** Eski Expo Go test derlemeleri kesilmesin diye şimdilik açık bırakılan şifresiz `http://92.5.114.10` erişimi, tüm kullanıcılar HTTPS alan adına geçtikten sonra gereksiz düz HTTP yüzeyi oluşturur.

- [ ] Tüm aktif mobil kurulumlar `https://habitpaw.harmony.engineer/api` sürümüne geçtikten sonra [deploy/caddy/habitpaw.caddy](deploy/caddy/habitpaw.caddy) dosyasındaki `http://92.5.114.10 { ... }` bloğunu kaldırın.
- [ ] Değişikliği sunucuya uygulayın:
  ```bash
  ./deploy/deploy.sh --bootstrap --domains "habitpaw.harmony.engineer"
  ```

---

## 12. Çalışma Süresi (Uptime) ve Yedek İzleme
**Neden:** Sunucu veya veritabanı kesintilerini kullanıcılar fark etmeden yakalamak ve felaket kurtarma yedeklerinin gerçekten oluştuğunu doğrulamak gerekir.

- [ ] **Harici Uptime İzleme:** UptimeRobot, Better Stack veya benzeri bir harici serviste `https://habitpaw.harmony.engineer/api/health` adresini 5 dakikada bir `HTTP 200` ve gövdede `"db":"up"` içerecek şekilde izlemeye alın.
- [ ] **Yedek Doğrulama:** Bootstrap sonrası sunucuda her gece `03:30` cron'unun `/home/ubuntu/HabitPaw/backups/daily-YYYYMMDD.sql.gz` dosyasını ürettiğini ve boyutunun sıfırdan büyük olduğunu periyodik kontrol edin:
  ```bash
  ssh -i ~/.ssh/ssh-key-2026-06-12.key -o IdentitiesOnly=yes ubuntu@92.5.114.10 "ls -lh /home/ubuntu/HabitPaw/backups/"
  ```

---

## İleride Kendi Alan Adına Geçiş Notu

İleride özel bir alan adı (ör. `yenialanadi.com`) satın alınırsa aşağıdaki adımlarla geçiş yapılabilir:
1. Yeni alan adı için DNS **A** kayıtlarını `92.5.114.10` adresine yönlendirin; destek e-postası ve SMTP (`MAIL_FROM`, SPF/DKIM) ayarlarını yeni alan adına göre güncelleyin.
2. Web sitesini ya GitHub Pages özel alan adı (`CNAME`) üzerinden ya da doğrudan Caddy ile (`./deploy/deploy.sh --bootstrap --domains "yenialanadi.com www.yenialanadi.com" --web`) yayınlayın.
3. `web/` (`canonical`, `og:url`, `og:image`, `sitemap.xml`, `robots.txt`, `404.html`, `delete-account.js` API tabanı), sunucu `.env` (`CORS_ORIGINS`, `APP_UPDATE_URL`), `store/` bağlantıları ve mobil `EXPO_PUBLIC_API_BASE_URL` değerlerini yeni alan adına göre güncelleyip yeni mobil sürüm derleyin.

---

## Lansman Sonrası Yol Haritası

1. **iOS (App Store) Yayını:** Yıllık **99 USD** tutarındaki Apple Developer Program üyeliğinin açılması, EAS/Xcode imzalama profillerinin kurulması ve App Store incelemesine gönderilmesi.
2. **İngilizce Uygulama İçi Yerelleştirme:** Mobil arayüz metinlerinin i18n yapısına taşınarak küresel mağaza kitlesi için `en` dil desteğinin eklenmesi.
3. **Sunucu Tabanlı Anlık (Push) Bildirimler:** Yerel bildirimlere ek olarak Expo Push / FCM üzerinden hatırlatma ve seri koruma bildirimleri.
4. **Hata İzleme (Sentry vb.):** Üretim mobil ve backend hatalarının KVKK uyumlu, PII/BYOK anahtarı sızdırmayacak şekilde merkezi izlenmesi.
5. **Prisma 7 Yükseltmesi:** Şema ve sorgu uyumluluğu test edilerek `@prisma/client` ve `prisma` 6.x sürümünün Prisma 7'ye planlı geçişi.
