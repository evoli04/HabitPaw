# Google Play Uygulama Erişimi (App Access) ve İnceleme Talimatları

Play Console → **Uygulama içeriği → Uygulama erişimi** bölümü için inceleme ekibine verilecek talimat metnidir.

---

## Play Console Seçimi
- **Seçenek:** **Uygulamanın tümü veya bir kısmı kısıtlıdır** (*All or some functionality is restricted*)
- **Gerekçe:** HabitPaw kullanıcı verilerini bulutta senkronize etmek için e-posta ve parola ile oturum açmayı gerektirir.

---

## İnceleme Ekibi İçin Giriş Bilgileri (Kopyalanabilir Metin)

> **Not (Lansman Öncesi):** Canlı backend (`https://habitpaw.harmony.engineer/api`) ve web sitesi (`https://semi-bicer.github.io/HabitPaw`) yayına alındıktan sonra inceleme için kalıcı bir demo hesabı oluşturup aşağıdaki `<REVIEW_EMAIL>` ve `<REVIEW_PASSWORD>` alanlarını gerçek bilgilerle doldurun. (Demo hesabını inceleme süresince silmeyin ve parolasını değiştirmeyin.)

### Talimat Adı
`Demo Hesap ile Giriş (Google Play İnceleme)`

### Kullanıcı Adı / E-posta
`<REVIEW_EMAIL>` *(ör. `inceleme@harmony.engineer` — deploy sonrası kayıt edilmeli)*

### Parola
`<REVIEW_PASSWORD>` *(deploy sonrası belirlenen güçlü parola)*

### Ek Talimatlar (Play Console "Additional Instructions" Alanı)
```text
1. Launch HabitPaw. On the Welcome screen, tap "Zaten hesabım var" (I already have an account).
2. Enter the review credentials provided above and tap "Giriş yap" (Sign in).
3. All core features can be tested immediately without any external key:
   - Create/edit/complete habits on the Home ("Ana Sayfa") and Habits ("Alışkanlıklarım") tabs.
   - Observe the virtual cat Paw's mood changes (5 states) and claim 30 in-app coins per completed habit.
   - Open Profile ("Profil") -> "Paw Mağazası" to unlock and equip accessories using earned in-app coins (no real-money purchases).
   - Switch themes (System/Light/Dark) and test account deletion only with a newly registered disposable account if needed.

Optional AI Feature (BYOK — Bring Your Own Key):
- Under Profile -> "Yapay Zeka Ayarları", users can optionally enter their own API key for Google Gemini, OpenAI, Anthropic Claude, or an OpenAI-compatible endpoint to request habit suggestions.
- API keys are stored only on the device (encrypted secure storage) and are never stored on our servers.
- The app does NOT ship with a built-in server API key; all core habit tracking, cat companion, progress, and shop features function completely without entering an AI key.
```
