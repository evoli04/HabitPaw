# Google Play Veri Güvenliği (Data Safety) Formu Yanıtları

Bu belge, Play Console → **Uygulama içeriği → Veri güvenliği** formunun HabitPaw kod tabanındaki gerçek veri akışına (`backend/prisma/schema.prisma`, `.delegation/api-contract.md`, `web/privacy.html`) göre soru soru yanıt kılavuzudur.

---

## 1. Genel Form Soruları

| Play Console Sorusu | Yanıt | Not / Gerekçe |
|---|---|---|
| Uygulamanız gerekli kullanıcı veri türlerinden herhangi birini topluyor veya paylaşıyor mu? | **Evet** | Hesap oluşturma, alışkanlık takibi, coin/mağaza ve isteğe bağlı YZ önerileri için veriler backend sunucusuna iletilir ve PostgreSQL veritabanında saklanır. |
| Toplanan tüm kullanıcı verileri aktarım sırasında şifreleniyor mu? | **Evet** *(yalnızca HTTPS canlıya alındıktan sonra)* | Play Console sürümü mutlaka HTTPS alan adına (`https://habitpaw.harmony.engineer/api`) bağlı olarak derlenmelidir. Geçiş dönemindeki `http://92.5.114.10/api` adresi şifresiz olduğundan üretim APK/AAB derlemesinde kullanılmamalıdır. |
| Kullanıcıların hesaplarının ve ilişkili verilerinin silinmesini istemeleri için bir yöntem sunuyor musunuz? | **Evet** | Uygulama içi: **Profil → Hesabı Sil** (`DELETE /api/auth/me`). Web silme bağlantısı: `https://semi-bicer.github.io/HabitPaw/delete-account.html`. |
| Kullanıcıların yalnızca bazı verilerini (hesabı silmeden) silme talebi sunuyor musunuz? | **Hayır** | Kullanıcılar tek tek alışkanlık silebilir; ancak Play formundaki bu seçenek "hesap dışı kapsamlı veri silme talebi mekanizması" içindir. Hesap silme yolu tam veri silmeyi sağlar. |
| Uygulamanız Google Play Aileler Politikası kapsamında bağımsız güvenlik incelemesi veya MASA rozeti beyan ediyor mu? | **Hayır** | Uygulama 13+ genel kitle içindir, Families programında değildir. |

---

## 2. Toplanan Veri Türleri ve İşleme Detayları

### A) Kişisel Bilgiler — E-posta Adresi
- **Kaynak:** `profiles.email` (`POST /api/auth/register`, `login`, `forgot-password`)
- **Toplanıyor mu?** **Evet**
- **Paylaşılıyor mu?** **Hayır**
  - *Açıklama:* Parola sıfırlama kodu (`POST /api/auth/forgot-password`) gönderilirken SMTP sağlayıcısı yalnızca veri işleyen hizmet sağlayıcı olarak e-postayı iletir; Google Play tanımına göre reklam, veri aracılığı veya bağımsız üçüncü taraf kullanımına yönelik bir "paylaşım" değildir.
- **Zorunlu mu, isteğe bağlı mı?** **Zorunlu** (hesap oluşturma ve kimlik doğrulama için gereklidir).
- **İşleme Amaçları:**
  - Uygulama işlevselliği (kimlik doğrulama, oturum yönetimi, parola sıfırlama)
  - Hesap yönetimi

### B) Kişisel Bilgiler — Ad
- **Kaynak:** `profiles.name` (isteğe bağlı görünen ad, `PATCH /api/auth/me`)
- **Toplanıyor mu?** **Evet**
- **Paylaşılıyor mu?** **Hayır**
- **Zorunlu mu, isteğe bağlı mı?** **İsteğe bağlı** (kullanıcı isterse boş bırakabilir).
- **İşleme Amaçları:**
  - Uygulama işlevselliği / Kişiselleştirme (ana ekranda selamlama).

### C) Uygulama Etkinliği / Kullanıcı İçeriği — Alışkanlıklar, Tamamlamalar, Coin & Mağaza, YZ Öneri Geçmişi
- **Kaynak:** `habits` (başlık, açıklama, sıklık, hatırlatma saati), `habit_completions` (tamamlama tarihleri), `cats` (kedi adı), `coin_transactions` ve `user_shop_items` (coin bakiyesi, ödül/harcama defteri, aksesuarlar), `ai_recommendations` (hedef metni, istek bağlamı, öneriler, model adı).
- **Play Console Veri Kategorisi:** **Uygulama içi diğer kullanıcı tarafından oluşturulan içerikler** (*Other user-generated content*) ve **Uygulama içi diğer işlemler / Uygulama etkileşimleri** (*Other actions*).
- **Toplanıyor mu?** **Evet**
- **Zorunlu mu, isteğe bağlı mı?**
  - Alışkanlık, tamamlama ve coin verileri kullanıcı özelliği kullandığında işlenir (temel uygulama işlevselliği).
  - Yapay zekâ öneri verileri **isteğe bağlıdır** (yalnızca kullanıcı BYOK özelliğini kullanırsa oluşur).
- **Paylaşılıyor mu? (BYOK Yapay Zekâ Sağlayıcısı Analizi):**
  - **Ne olur?** Kullanıcı isteğe bağlı olarak yapay zekâ önerisi istediğinde, girdiği hedef metni ve mevcut alışkanlık başlıkları/sıklıkları kullanıcının **kendi seçtiği ve kendi API anahtarını girdiği** üçüncü taraf LLM sağlayıcısına (Google Gemini, OpenAI, Anthropic Claude veya kullanıcının tanımladığı OpenAI uyumlu uç nokta) backend üzerinden iletilir.
  - **Play Tanımına Göre Değerlendirme:**
    - Google Play politikası; kullanıcının talebi üzerine doğrudan başlatılan (*user-initiated*) ve kullanıcının kendi yapılandırdığı üçüncü taraf servise yaptığı aktarımlar ile uygulamanın kendi veri paylaşımı arasında ayrım yapar. HabitPaw hiçbir veriyi reklam ağlarına, analitik servislerine veya veri simsarlarına aktarmaz.
    - Ancak istek backend sunucumuz üzerinden geçirildiği için inceleme sırasında muhafazakâr ve şeffaf kalmak adına **iki seçenekten biri** uygulanmalıdır:
      1. **Önerilen (Muhafazakâr/Güvenli) Beyan:** Play Console'da *Diğer kullanıcı tarafından oluşturulan içerikler* satırı için **"Kullanıcı isteğiyle seçilen YZ sağlayıcısına aktarılabilir"** kapsamında `Paylaşılıyor = Evet` (yalnızca **Uygulama işlevselliği** amacıyla; isteğe bağlı) işaretlenip veri güvenliği notunda BYOK olduğu belirtilir — veya
      2. **Kullanıcı Başlatmalı Aktarım İstisnası:** Kullanıcı kendi anahtarını ve hedef sağlayıcısını bizzat seçip isteği tetiklediği için Google Play'in *"user-initiated actions where the user reasonably expects the data to be sent to a third party"* istisnasına dayanarak `Paylaşılıyor = Hayır` seçilebilir.
    - **Tavsiye:** İncelemede sürpriz ret riskini sıfırlamak için yalnızca **Uygulama içi diğer kullanıcı tarafından oluşturulan içerikler** için isteğe bağlı BYOK aktarımını ya açıkça beyan edin ya da uygulama içi inceleme notunda BYOK mekanizmasını açıklayın.

### D) Güvenlik ve Sunucu Kayıtları (IP Adresi, Erişim Logları ve Giriş Denemesi Sayacı)
- **Kaynak:** Caddy erişim logları (`/var/log/caddy/habitpaw-access.log`: dosya başına 10 MB rotasyon, en fazla 10 geçmiş dosya), backend erişim logları (`request-timing.middleware.ts`: zaman, `requestId`, yöntem, yol [sorgu dizesi hariç], durum kodu, süre ve kimlikli istekte `userId`; başlık/gövde/parola/BYOK anahtarı loglanmaz; PM2 logları `/etc/logrotate.d/habitpaw-pm2` ile günlük/`maxsize 10M`/en fazla 14 dosya olarak döndürülür), hız sınırlama (`AuthThrottlerGuard`, `AiThrottlerGuard` — `req.ip`) ve bellek içi 15 dakikalık başarısız giriş denemesi sayacı (`LoginAttemptTracker`).
- **Toplanıyor mu?** **Evet** (geçici teknik güvenlik ve hız sınırlama amacıyla).
- **Paylaşılıyor mu?** **Hayır**
- **Zorunlu mu?** **Evet**
- **İşleme Amaçları:** Güvenlik, sahtekârlık önleme ve uyumluluk (*Fraud prevention, security, and compliance*).
- *Not:* Uygulama cihazdan GPS/konum izni (`ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION`) **almaz**. Sunucu yalnızca ters vekil (`127.0.0.1` loopback) üzerinden gelen IP'yi hız sınırlama için kullanır; yaklaşık konum çıkarımı yapılmaz. `X-Timezone` başlığı ise yalnızca istek anında "bugün" tarihini hesaplamak için kullanılır ve sunucuda saklanmaz.

### E) Toplanmayan / Sunucuda Saklanmayan Veriler ve Yerel Cihaz İşlemleri
- **BYOK LLM API Anahtarı:** Yalnızca cihazda (`expo-secure-store`) saklanır; öneri isteğinde veya bağlantı testinde seçilen sağlayıcıya geçici olarak iletilir, backend veritabanına kaydedilmez ve loglara yazılmaz.
- **Parola ve sıfırlama kodları:** Sunucuda yalnızca parolaların `scrypt` özeti ve 15 dakika geçerli şifre sıfırlama kodlarının SHA-256 özeti tutulur; açık parola saklanmaz.
- **Cihazda çevrimdışı önbellek:** Alışkanlık, ilerleme, coin ve mağaza verilerinin bir kopyası çevrimdışı görüntüleme için cihazda en fazla 24 saat tutulur; çıkışta ve hesap silmede temizlenir. Kimlik bilgileri, token'lar ve BYOK anahtarı bu önbelleğe girmez.
- **Açılışta sürüm/bakım kontrolü (`GET /api/app-config`):** Açılışta ve ön plana dönüşte sürüm/bakım bilgisini okur; sunucuya kişisel veri göndermez.
- **Yerel bildirimler:** Alışkanlık hatırlatmaları cihazda yerel olarak zamanlanır; sunucudan push bildirim gönderilmez ve push token'ı toplanmaz.
- **Reklam kimliği, üçüncü taraf analitik, çökme izleyici, rehber, fotoğraf, mikrofon, konum:** **Hiçbiri toplanmaz.**

---

## 3. Veri Güvenliği Uygulamaları Özeti
- **Aktarım sırasında şifreleme:** Evet (`https://habitpaw.harmony.engineer` TLS).
- **Hesap silme talebi:** Evet — uygulama içi (**Profil → Hesabı Sil**) ve web (`https://semi-bicer.github.io/HabitPaw/delete-account.html`).
- **Silme sonrası yedek temizliği:** Canlı veritabanından anında cascade silme; günlük/migration veritabanı yedeklerinden en fazla 14 gün içinde otomatik temizlenir.
- **Bağımsız güvenlik incelemesi:** Yok (Hayır).
