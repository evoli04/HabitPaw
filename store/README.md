# HabitPaw — Google Play Yayınlama Kontrol Listesi ve Mağaza Paketi

Bu klasör, HabitPaw Android uygulamasını Google Play Store'da sıfırdan yayına almak için gereken metinleri, form yanıtlarını, görselleri ve adım adım kontrol listesini içerir.

> **iOS / App Store Notu:** iOS App Store yayını için yıllık **99 USD** tutarında **Apple Developer Program** üyeliği gerekir; iOS mağaza yayını şu aşamada kapsam dışıdır.

---

## Paket İçeriği

- [play/listing-tr.md](play/listing-tr.md) — Türkçe (`tr-TR`) mağaza adı, kısa/tam açıklama, kategori ve etiketler
- [play/listing-en.md](play/listing-en.md) — İngilizce (`en-US` / `en-GB`) mağaza listesi metinleri
- [play/data-safety.md](play/data-safety.md) — Play Console *Veri güvenliği* (Data Safety) soru-cevap rehberi
- [play/content-rating.md](play/content-rating.md) — IARC içerik derecelendirmesi, 13+ hedef kitle ve reklam yok beyanı
- [play/app-access.md](play/app-access.md) — Google Play inceleme ekibi için oturum açma ve BYOK talimatları
- `play/icon-512.png` — 512×512 yüksek çözünürlüklü uygulama simgesi (`mobile/assets/icon.png` kaynağından)
- `play/feature-graphic.png` — 1024×500 özellik grafiği (`Feature Graphic`)
- `play/screenshots/` — Telefon ekran görüntüleri klasörü *(orkestratör tarafından eklenecek)*

---

## Adım Adım Play Console Yayınlama Kontrol Listesi

### 1. Geliştirici Hesabı ve İlk Kurulum
- [ ] **Google Play Console** geliştirici hesabı oluşturun (**25 USD** tek seferlik kayıt ücreti) ve kimlik/ödeme doğrulamasını tamamlayın.
- [ ] Play Console'da **Uygulama oluştur** adımıyla uygulamayı açın:
  - Uygulama adı: `HabitPaw: Alışkanlık Takibi`
  - Varsayılan dil: `Türkçe (Türkiye) – tr-TR`
  - Uygulama türü: **Uygulama** (Ücretsiz)
  - Geliştirici Program Politikaları onaylarını işaretleyin.

### 2. İmzalama Anahtarı (Play App Signing) ve AAB Hazırlığı
- [ ] **Yerel yükleme anahtarı (`~/.habitpaw-release/upload.jks`)**: Bu dosya Play App Signing için **yükleme anahtarıdır (upload key)**. Kesinlikle kaybedilmemeli, repoya konulmamalı ve şifreli/çevrimdışı bir yedek konumda saklanmalıdır.
- [ ] İlk `.aab` yüklemesinde **Play App Signing**'i etkinleştirin (Google Play dağıtım anahtarını yönetir, yerel `.jks` yükleme anahtarı olur).
- [ ] Üretim `.aab` dosyasının `EXPO_PUBLIC_API_BASE_URL=https://habitpaw.harmony.engineer/api` (HTTPS) ile derlendiğini ve `mobile/build-output/*.aab` yolunda hazır olduğunu doğrulayın.
- [ ] `https://semi-bicer.github.io/HabitPaw/`, `https://semi-bicer.github.io/HabitPaw/privacy.html`, `https://semi-bicer.github.io/HabitPaw/terms.html`, `https://semi-bicer.github.io/HabitPaw/delete-account.html` ve `https://habitpaw.harmony.engineer/api/health` adreslerinin canlı ve erişilebilir olduğunu doğrulayın.

### 3. Uygulama İçeriği Beyanları (App Content)
- [ ] **Gizlilik Politikası:** `https://semi-bicer.github.io/HabitPaw/privacy.html` girin.
- [ ] **Uygulama Erişimi (`app-access.md`):** "Kısıtlı / oturum açma gerektirir" seçin; canlı demo hesabı oluşturup e-posta/parolayı ve BYOK notunu ekleyin.
- [ ] **Reklamlar (`content-rating.md`):** **Hayır, uygulamam reklam içermiyor** seçin.
- [ ] **İçerik Derecelendirmesi (`content-rating.md`):** IARC anketini doldurun (`PEGI 3` / `Everyone`).
- [ ] **Hedef Kitle (`content-rating.md`):** **13–15, 16–17, 18+** seçin; *Families (Aileler)* programına girmeyin.
- [ ] **Veri Güvenliği (`data-safety.md`):** Tüm soruları ve `https://semi-bicer.github.io/HabitPaw/delete-account.html` silme bağlantısını girin.
- [ ] **Devlet Uygulamaları / Haber / Finans / Sağlık beyanları:** Gerekli standart "uygulanmaz" seçimlerini tamamlayın.

### 4. Mağaza Listesi ve Görseller
- [ ] `play/listing-tr.md` ve `play/listing-en.md` metinlerini ilgili dillere yapıştırın.
- [ ] Kategori olarak **Verimlilik** (*Productivity*) ve en fazla 5 etiketi seçin.
- [ ] İletişim e-postası `habitpaw@harmony.engineer`, web sitesi `https://semi-bicer.github.io/HabitPaw` girin.
- [ ] `play/icon-512.png` (512×512) ve `play/feature-graphic.png` (1024×500) dosyalarını yükleyin.
- [ ] `play/screenshots/` içine eklenecek telefon ekran görüntülerini (en az 2, önerilen 4–8 adet; PNG/JPEG, 9:16 dikey önerilir) yükleyin.

### 5. Yayın Kanalları Sırası (Dahili → Kapalı → Üretim)
1. **Dahili Test (*Internal testing*):**
   - [ ] `mobile/build-output/*.aab` paketini yükleyin ve sürüm notlarını ekleyin.
   - [ ] Kendi cihazlarınızda kurulumu, oturum açmayı, bildirimleri, coin/mağaza akışını ve hesap silmeyi doğrulayın.
2. **Kapalı Test (*Closed testing*):**
   - [ ] **Kişisel Play Console hesap kuralı:** Kasım 2023 sonrası açılan kişisel geliştirici hesaplarında Üretim erişimi açılmadan önce **en az 12 test kullanıcısının 14 gün boyunca kesintisiz** kapalı testte kalması zorunludur (kurumsal hesaplarda bu zorunluluk uygulanmaz).
   - [ ] Test kullanıcılarını e-posta/Google Grubu ile davet edin ve 14 günlük sürenin dolmasını bekleyin.
3. **Üretim (*Production*):**
   - [ ] Kapalı test onayı alındıktan sonra aynı doğrulanmış AAB'yi Üretim kanalına yükseltin (*Promote release*) ve incelemeye gönderin.

---

## Sürüm Notları Şablonu (`Release Notes`)

### Türkçe (`tr-TR`)
```xml
<tr-TR>
HabitPaw 1.0.0 ilk sürümü yayında!
• Günlük, hafta içi ve hafta sonu alışkanlık takibi ile hatırlatmalar
• Tamamlama oranına göre değişen 5 farklı ruh haliyle sanal kedin Paw
• Her tamamlanan alışkanlıktan coin kazanma ve Paw Mağazası aksesuarları
• Kendi API anahtarınla (BYOK) yapay zekâ alışkanlık önerileri (Gemini, OpenAI, Claude)
• Açık, Koyu ve Sistem tema desteği — tamamen reklamsız
</tr-TR>
```

### İngilizce (`en-US`)
```xml
<en-US>
HabitPaw 1.0.0 initial release!
• Daily, weekday, and weekend habit tracking with local reminders
• Virtual cat Paw reacting across 5 mood states as you complete habits
• Earn in-app coins and unlock accessories in Paw's Wardrobe (no IAP)
• Optional AI habit suggestions using your own API key (BYOK: Gemini, OpenAI, Claude)
• System, Light, and Dark themes — 100% ad-free
</en-US>
```
