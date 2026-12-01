# HabitPaw Lansman Kontrol Listesi (`LAUNCH.md`)

Bu belge, HabitPaw'ın geliştirme ortamından canlı yayına (`https://habitpaw.app` + Google Play Store) geçişi için uygulanacak sıralı lansman adımlarını ve kopyala-yapıştır komutlarını içerir.

> **Önemli — Sunucu Paylaşımı:** `92.5.114.10` sunucusunda Harmony projesine ait servisler de çalışmaktadır. Sunucuda hiçbir zaman `pm2 stop/restart/delete all` çalıştırmayın; yalnızca `habitpaw-backend` hedefleyin. Ayrıntılar: [deploy/README.md](deploy/README.md).

---

## 1. Alan Adı Satın Alma (`habitpaw.app`)
**Neden:** Google Play Veri Güvenliği aktarım şifrelemesi şartını sağlamak, `.app` uzantısının zorunlu HTTPS/HSTS güvenliğinden yararlanmak ve yasal sayfaları kurumsal bir adreste sunmak için özel alan adı gereklidir.

- [ ] **Alan adı durumu:** `habitpaw.app` 1 Aralık 2026 itibarıyla RDAP kayıtlarında boşta görünüyordu; satın almadan önce kayıt kuruluşunda müsaitliğini son kez doğrulayın.
- [ ] **Kayıt kuruluşu:** **Cloudflare Registrar** veya **Porkbun** üzerinden kaydedin (`.app` alan adları genellikle yıllık ~14–16 USD bandındadır; registrar fiyatını ödeme öncesi kontrol edin).
- [ ] **HSTS ve HTTPS notu:** `.app` üst düzey alan adı tarayıcılarda HSTS ön yüklüdür (*HSTS preloaded*); tarayıcılar bu alan adına yalnızca HTTPS üzerinden bağlanır. Caddy sunucuda Let's Encrypt sertifikasını otomatik alıp yeniler.

---

## 2. DNS Kayıtlarını Ayarlama
**Neden:** Caddy'nin Let's Encrypt ACME HTTP-01/TLS-ALPN doğrulamasını geçip otomatik HTTPS sertifikası alabilmesi için alan adının doğrudan sunucu IP'sine işaret etmesi gerekir.

- [ ] DNS panelinizde aşağıdaki iki **A** kaydını oluşturun:
  - `@` → `92.5.114.10`
  - `www` → `92.5.114.10`
- [ ] **Cloudflare kullanıyorsanız:** İlk sertifika alınana kadar her iki kaydı da **"DNS only" (gri bulut)** olarak bırakın; aksi hâlde Cloudflare proxy'si Caddy'nin ilk sertifika doğrulamasını veya SSL modunu bozabilir.
- [ ] Yayılımı doğrulayın:
  ```bash
  dig +short A habitpaw.app
  dig +short A www.habitpaw.app
  ```

---

## 3. Destek E-postası ve Şifre Sıfırlama SMTP Kurulumu
**Neden:** Yasal sayfalarda ve mağaza listesinde yer alan `destek@habitpaw.app` adresine gelen kullanıcı taleplerini almak ve `POST /api/auth/forgot-password` akışında 6 haneli sıfırlama kodlarını göndermek için e-posta altyapısı şarttır.

- [ ] **Gelen destek e-postası (`destek@habitpaw.app`):** Alan adını Cloudflare DNS'e bağlayıp **Email → Email Routing** üzerinden `destek@habitpaw.app` adresini kendi e-postanıza yönlendirin.
- [ ] **Giden SMTP sağlayıcısı (şifre sıfırlama):** **Resend** veya **Brevo** hesabı açıp `habitpaw.app` alan adı için DNS'e verilen **SPF** ve **DKIM** kayıtlarını ekleyin (doğrulama tamamlanmadan gönderilen kodlar spam'e düşebilir).
- [ ] Sunucudaki `/home/ubuntu/HabitPaw/backend/.env` dosyasına (şablon: [backend/.env.example](backend/.env.example)) SMTP bilgilerini elle ekleyin:
  ```env
  SMTP_HOST=smtp.resend.com
  SMTP_PORT=465
  SMTP_SECURE=true
  SMTP_USER=resend
  SMTP_PASS=<saglayicidan-alinan-smtp-parolasi>
  MAIL_FROM="HabitPaw <destek@habitpaw.app>"
  ```
  *(Not: `NODE_ENV=production` iken `SMTP_HOST` tanımlıysa `MAIL_FROM` zorunludur.)*

---

## 4. Sunucu `.env` Üretim Önerileri
**Neden:** Üretimde yapılandırılmış JSON erişim logları ve `GET /api/app-config` üzerinden sürüm/bakım kontrolü sunabilmek için önerilen ortam değişkenlerinin ayarlanması gerekir.

- [ ] `/home/ubuntu/HabitPaw/backend/.env` dosyasında aşağıdaki değerlerin tanımlı olduğunu doğrulayın (referans: [backend/.env.example](backend/.env.example)):
  ```env
  NODE_ENV=production
  HOST=127.0.0.1
  PORT=3002
  LOG_FORMAT=json
  MIN_APP_VERSION=1.0.0
  LATEST_APP_VERSION=1.0.0
  APP_UPDATE_URL=https://habitpaw.app/#indir
  MAINTENANCE_MODE=false
  MAINTENANCE_MESSAGE=
  ```
- [ ] Düzenleme sonrası yalnızca HabitPaw sürecini yenileyin:
  ```bash
  ssh -i ~/.ssh/ssh-key-2026-06-12.key -o IdentitiesOnly=yes ubuntu@92.5.114.10
  source ~/.nvm/nvm.sh
  pm2 reload habitpaw-backend --update-env
  ```

---

## 5. Sunucuyu Başlatma, Web/APK Yükleme ve Duman Testi
**Neden:** Tek komutla Caddy HTTPS yapılandırmasını, statik tanıtım/yasal sayfalarını, Android APK indirme paketini, veritabanı migration'larını ve otomatik yedekleme/log rotasyonunu devreye almak ve hemen ardından canlı uçtan uca duman testiyle doğrulamak gerekir.

- [ ] Önce planı kuru çalıştırarak kontrol edin:
  ```bash
  ./deploy/deploy.sh --dry-run --bootstrap --domains "habitpaw.app www.habitpaw.app" --web --apk mobile/build-output/habitpaw-1.0.0-1-prod-arm64.apk
  ```
- [ ] Gerçek deploy'u çalıştırın (APK dosyası `wt/mobile-launch` dalında `ABI=arm64-v8a API_URL=https://habitpaw.app/api bash mobile/scripts/build-android-release.sh` ile üretildikten sonra):
  ```bash
  ./deploy/deploy.sh --bootstrap --domains "habitpaw.app www.habitpaw.app" --web --apk mobile/build-output/habitpaw-1.0.0-1-prod-arm64.apk
  ```
- [ ] Canlı API üzerinde uçtan uca duman testini çalıştırın ([deploy/smoke-test.mjs](deploy/smoke-test.mjs)):
  ```bash
  node deploy/smoke-test.mjs https://habitpaw.app/api
  ```
- [ ] Web sayfalarının ve APK bağlantısının HTTP 200 döndüğünü doğrulayın:
  ```bash
  curl -fsSI https://habitpaw.app/
  curl -fsSI https://habitpaw.app/privacy
  curl -fsSI https://habitpaw.app/delete-account
  curl -fsSI https://habitpaw.app/downloads/habitpaw-latest.apk
  ```

---

## 6. Android İmza Anahtarı Yedeği (`~/.habitpaw-release/`)
**Neden:** Play App Signing yükleme anahtarı (`upload.jks`) kaybedilirse Google Play Console'da destek ekibi üzerinden anahtar sıfırlama süreci yürütülmeden yeni sürüm yüklenemez.

- [ ] `~/.habitpaw-release/upload.jks` ve `~/.habitpaw-release/keystore.properties` dosyalarını **en az iki güvenli, şifreli ortama** (ör. parola yöneticisi eki + şifreli çevrimdışı disk) yedekleyin:
  ```bash
  tar -C "$HOME" -czf habitpaw-release-backup.tar.gz .habitpaw-release
  gpg --symmetric --cipher-algo AES256 habitpaw-release-backup.tar.gz
  rm -f habitpaw-release-backup.tar.gz
  ```
- [ ] Yedek dosyasını asla Git deposuna eklemeyin.

---

## 7. Mobil Yapılandırma ve Sürüm Yükseltme Kuralı
**Neden:** Üretim derlemelerinin yalnızca HTTPS uç noktasına bağlanması ve her Play Console yüklemesinde Android `versionCode` değerinin benzersiz biçimde artması zorunludur.

- [ ] `mobile/.env` dosyasını (`wt/mobile-launch` dalındaki `mobile/.env.example` şablonuna uygun olarak) canlı HTTPS adresine ayarlayın:
  ```env
  EXPO_PUBLIC_API_BASE_URL=https://habitpaw.app/api
  ```
- [ ] **Sürüm yükseltme kuralı:** Her yeni mağaza veya APK yayınında `mobile/app.json` (`wt/mobile-launch`) içindeki şu iki alanı mutlaka güncelleyin:
  - `expo.version` (semantik sürüm, ör. `"1.0.0"` → `"1.0.1"`)
  - `expo.android.versionCode` (her yüklemede en az +1 artan tam sayı, ör. `1` → `2`)
- [ ] Yeni tam üretim APK + Play Store AAB derlemesini çalıştırın (`mobile/scripts/build-android-release.sh`, `wt/mobile-launch` dalında):
  ```bash
  API_URL=https://habitpaw.app/api bash mobile/scripts/build-android-release.sh
  ```
  Üretilen `mobile/build-output/*.aab` paketini Play Console'a yükleyin.

---

## 8. Google Play Yayın Adımları
**Neden:** Google Play kişisel hesap politikaları (kapalı test kuralı) ve inceleme ekibi gereksinimleri eksiksiz karşılanmadan üretim yayını onaylanmaz.

- [ ] Ayrıntılı kontrol listesi için [store/README.md](store/README.md) kılavuzunu izleyin:
  1. Google Play Console geliştirici hesabını açın (**25 USD** tek seferlik ücret) ve kimlik doğrulamasını tamamlayın.
  2. Dahili test kanalına `mobile/build-output/*.aab` paketini yükleyip Play App Signing'i etkinleştirin.
  3. Kişisel hesaplar için **Kapalı Test** kanalında **en az 12 test kullanıcısının 14 gün boyunca kesintisiz** katılımını tamamlayın.
  4. [store/play/app-access.md](store/play/app-access.md) içindeki `<REVIEW_EMAIL>` ve `<REVIEW_PASSWORD>` yer tutucuları için canlı sistemde kalıcı bir inceleme hesabı oluşturup Play Console **Uygulama erişimi** formuna girin.
  5. [store/play/listing-tr.md](store/play/listing-tr.md), [store/play/listing-en.md](store/play/listing-en.md), [store/play/data-safety.md](store/play/data-safety.md), [store/play/content-rating.md](store/play/content-rating.md) ve `store/play/` görsellerini (+ `store/play/screenshots/` ekran görüntülerini) yükleyin.

---

## 9. Yasal Güncellemeler ve VERBİS Kontrolü
**Neden:** KVKK m.10 aydınlatma yükümlülüğü kapsamında kullanıcıların gerçek veri sorumlusu kimliğini ve iletişim adresini görmesi gerekir.

- [ ] [web/privacy.html](web/privacy.html) içindeki `<!-- LANSMAN ÖNCESİ: veri sorumlusunun resmi adı/unvanı ve adresi yazılmalı -->` HTML yorumunu bularak veri sorumlusunun resmi adını/unvanını ve açık adresini metne ekleyin; ardından `./deploy/deploy.sh --web` ile güncelleyin.
- [ ] **VERBİS (Veri Sorumluları Sicil Bilgi Sistemi) kontrolü:** Yıllık çalışan sayısı 50'den az ve yıllık mali bilanço toplamı 100 milyon TL'den az olan, ayrıca ana faaliyet konusu özel nitelikli kişisel veri işleme olmayan veri sorumluları Kişisel Verileri Koruma Kurulu istisnası kapsamındadır. Güncel eşiklerin ve muafiyet şartlarının projeniz/tüzel kişiliğiniz için geçerli olup olmadığını kontrol edin. *(Bu madde bilgilendirme amaçlıdır ve hukuki tavsiye niteliği taşımaz.)*

---

## 10. Geçiş Dönemi IP Bloğunun Kaldırılması (`92.5.114.10`)
**Neden:** Eski Expo Go test derlemeleri kesilmesin diye şimdilik açık bırakılan şifresiz `http://92.5.114.10` erişimi, tüm kullanıcılar HTTPS alan adına geçtikten sonra gereksiz düz HTTP yüzeyi oluşturur.

- [ ] Tüm aktif mobil kurulumlar `https://habitpaw.app/api` sürümüne geçtikten sonra [deploy/caddy/habitpaw.caddy](deploy/caddy/habitpaw.caddy) dosyasındaki `http://92.5.114.10 { ... }` bloğunu kaldırın.
- [ ] Değişikliği sunucuya uygulayın:
  ```bash
  ./deploy/deploy.sh --bootstrap --domains "habitpaw.app www.habitpaw.app"
  ```

---

## 11. Çalışma Süresi (Uptime) ve Yedek İzleme
**Neden:** Sunucu veya veritabanı kesintilerini kullanıcılar fark etmeden yakalamak ve felaket kurtarma yedeklerinin gerçekten oluştuğunu doğrulamak gerekir.

- [ ] **Harici Uptime İzleme:** UptimeRobot, Better Stack veya benzeri bir harici serviste `https://habitpaw.app/api/health` adresini 5 dakikada bir `HTTP 200` ve gövdede `"db":"up"` içerecek şekilde izlemeye alın.
- [ ] **Yedek Doğrulama:** Bootstrap sonrası sunucuda her gece `03:30` cron'unun `/home/ubuntu/HabitPaw/backups/daily-YYYYMMDD.sql.gz` dosyasını ürettiğini ve boyutunun sıfırdan büyük olduğunu periyodik kontrol edin:
  ```bash
  ssh -i ~/.ssh/ssh-key-2026-06-12.key -o IdentitiesOnly=yes ubuntu@92.5.114.10 "ls -lh /home/ubuntu/HabitPaw/backups/"
  ```

---

## Lansman Sonrası Yol Haritası

1. **iOS (App Store) Yayını:** Yıllık **99 USD** tutarındaki Apple Developer Program üyeliğinin açılması, EAS/Xcode imzalama profillerinin kurulması ve App Store incelemesine gönderilmesi.
2. **İngilizce Uygulama İçi Yerelleştirme:** Mobil arayüz metinlerinin i18n yapısına taşınarak küresel mağaza kitlesi için `en` dil desteğinin eklenmesi.
3. **Sunucu Tabanlı Anlık (Push) Bildirimler:** Yerel bildirimlere ek olarak Expo Push / FCM üzerinden hatırlatma ve seri koruma bildirimleri.
4. **Hata İzleme (Sentry vb.):** Üretim mobil ve backend hatalarının KVKK uyumlu, PII/BYOK anahtarı sızdırmayacak şekilde merkezi izlenmesi.
5. **Prisma 7 Yükseltmesi:** Şema ve sorgu uyumluluğu test edilerek `@prisma/client` ve `prisma` 6.x sürümünün Prisma 7'ye planlı geçişi.
