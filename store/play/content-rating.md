# Google Play İçerik Derecelendirmesi (IARC) ve Hedef Kitle Rehberi

Play Console → **Uygulama içeriği → İçerik derecelendirmesi** ve **Hedef kitle ve içerik** bölümleri için yanıt rehberidir.

---

## 1. IARC Anketi Yanıtları

- **Kategori seçimi:** **Utility, Productivity, Communication, or Other** (*Yardımcı Uygulama / Verimlilik*)

| Anket Başlığı | Yanıt | Gerekçe |
|---|---|---|
| Şiddet, kan, korku veya rahatsız edici görseller var mı? | **Hayır** | Uygulama yalnızca alışkanlık listeleri ve sevimli kedi illüstrasyonları içerir. |
| Cinsellik, çıplaklık veya yetişkin temaları var mı? | **Hayır** | Tamamen genel kullanıma uygun arayüz. |
| Küfür, kaba dil veya hakaret var mı? | **Hayır** | Sabit Türkçe metinler motive edici ve naziktir. |
| Kumar, bahis veya gerçek parayla ödül/şans oyunu mekaniği var mı? | **Hayır** | Uygulamadaki coinler yalnızca alışkanlık tamamlayarak kazanılır; gerçek parayla satılmaz, nakde çevrilmez ve rastgele şans/kumar mekaniği içermez. |
| Kontrollü maddeler (alkol, tütün, uyuşturucu) özendiriliyor veya tasvir ediliyor mu? | **Hayır** | — |
| Kullanıcılar arası etkileşim (sohbet, yorum, arkadaşlık, içerik paylaşımı) var mı? | **Hayır** | Uygulama tamamen bireysel kullanım içindir; sosyal akış veya mesajlaşma yoktur. |
| Uygulama kullanıcının fiziksel konumunu paylaşıyor mu? | **Hayır** | Konum izni istenmez. İsteklerde gönderilen `X-Timezone` başlığı yalnızca cihazın IANA saat dilimi adıdır (günün başlangıcını doğru hesaplamak için). |
| Uygulama dijital ürün satışı (uygulama içi satın alma) sunuyor mu? | **Hayır** | Mağaza aksesuarları yalnızca oyun içi coinlerle açılır; gerçek ödeme sistemi yoktur. |
| Uygulama içinde kısıtlanmamış web erişimi / tarayıcı var mı? | **Hayır** | Uygulama içi web tarayıcı yoktur. |

**Beklenen IARC Derecelendirmesi:** `PEGI 3` / `ESRB Everyone (E)` / `USK 0` (tüm yaş grupları için temiz içerik).

---

## 2. Hedef Kitle Seçimi ve Aileler (Families) Programı

- **Önerilen Hedef Yaş Grubu:** **13–15, 16–17, 18 ve üzeri (13+)**
- **Uygulama çocuklara yönelik reklam/içerik çekiciliğine sahip mi?** → **Hayır**

### Neden Google Play Families (Aileler) Programına Girilmemeli?
1. **Hesap kaydı ve yaş/ebeveyn kapısı:** HabitPaw açılışta e-posta ve parola ile hesap oluşturma gerektirir; 13 yaş altı çocuklar için COPPA/KVKK uyumlu doğrulanabilir ebeveyn onayı ve ebeveyn kapısı akışı tasarlanmamıştır.
2. **Üçüncü taraf BYOK yapay zekâ entegrasyonu:** İsteğe bağlı yapay zekâ özelliği kullanıcının Google Gemini, OpenAI, Anthropic Claude gibi harici servislerden kendi API anahtarını almasını gerektirir. Bu servislerin kullanım şartları genellikle 13+ veya 18+ yaş sınırı uygular ve üretken yapay zekâ yanıtları Families programının katı içerik/denetim gereksinimleriyle uyumsuz riskler doğurur.
3. **Kullanım amacı:** Uygulama ergen ve yetişkin kullanıcıların günlük rutin, verimlilik ve kişisel gelişim takibi için geliştirilmiştir. Aileler programına yanlışlıkla dahil olmak, ek uyum incelemeleri ve API/özellik kısıtlamaları nedeniyle gereksiz ret riskine yol açar.

---

## 3. Reklam Beyanı (Ads Declaration)

- **Uygulamanız reklam içeriyor mu?** → **Hayır, uygulamam reklam içermiyor**
  - Kod tabanında hiçbir reklam SDK'sı (`AdMob`, `AppLovin`, `Unity Ads` vb.) yoktur.
