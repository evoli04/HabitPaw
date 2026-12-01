# HabitPaw — Sunucu, Alan Adı, HTTPS ve Deploy Kılavuzu

Bu kılavuz; HabitPaw NestJS backend servisinin, statik tanıtım ve yasal web sayfalarının (`web/`), alan adı / HTTPS yapılandırmasının ve veritabanı yedekleme düzeninin `92.5.114.10` Ubuntu 22.04 sunucusunda yönetimi içindir.

> **Önemli — Aynı sunucudaki diğer servisler:**
> Sunucuda Harmony projesine ait `harmony-backend` (PM2, port `3000`) ve `pgbouncer` (port `3001`) çalışmaktadır.
> Bu servislere **asla** dokunmayın (`pm2 stop/restart/delete all` çalıştırmayın); yalnızca `habitpaw-backend` adını hedefleyin.

---

## Sunucu Mimarisi Özeti

- **Backend dizini:** `/home/ubuntu/HabitPaw/backend`
- **Statik site dizini:** `/var/www/habitpaw` (APK dosyaları `/var/www/habitpaw/downloads/habitpaw-latest.apk`)
- **Yedekleme dizini:** `/home/ubuntu/HabitPaw/backups`
- **PM2 süreci:** `habitpaw-backend` (`fork` modu, 1 instance, `dist/main.js`, bellek limiti `300M`)
- **Uygulama portu:** `127.0.0.1:3002` (`/api/*` ön eki)
- **Veritabanı:** Yerel PostgreSQL 14 (`127.0.0.1:5432`), `habitpaw` rolü ve `habitpaw` veritabanı
- **Reverse proxy & statik sunucu:** Caddy 2 (`/etc/caddy/sites/habitpaw.caddy`, `/etc/caddy/Caddyfile` içindeki `import /etc/caddy/sites/*.caddy` satırı ile yüklenir; erişim logları `/var/log/caddy/habitpaw-access.log`)

---

## Gizli Bilgiler ve `.env` Güvenliği

- Veritabanı parolası (`DATABASE_URL`) ve `JWT_SECRET` **ilk kurulumda sunucu üzerinde üretilir** (`openssl`) ve yalnızca sunucudaki `/home/ubuntu/HabitPaw/backend/.env` dosyasına (`chmod 600`) yazılır.
- Bu gizli değerler hiçbir zaman repoya, lokal makineye veya terminal çıktılarına yazılmaz.
- Hiçbir AI sağlayıcı anahtarı sunucuda tutulmaz (BYOK mimarisi: kullanıcılar kendi anahtarlarını mobil uygulamada saklar).

---

## 1. Alan Adı Satın Alma ve DNS Ayarları

Önerilen alan adı: **`habitpaw.app`**

1. **Alan adı satın alma:** Cloudflare Registrar veya Porkbun üzerinden `habitpaw.app` alan adını kaydedin.
2. **DNS A kayıtları:** DNS yönetim panelinde aşağıdaki iki **A** kaydını oluşturun (Cloudflare kullanıyorsanız Caddy'nin Let's Encrypt sertifikasını doğrudan alabilmesi için ilk kurulumda proxy turuncu bulutu kapalı / *DNS only* tutmanız önerilir):
   - `@` → `92.5.114.10`
   - `www` → `92.5.114.10`
3. DNS yayılımı tamamlandıktan sonra bootstrap + web + backend kurulumunu çalıştırın:
   ```bash
   ./deploy/deploy.sh --bootstrap --domains "habitpaw.app www.habitpaw.app" --web
   ```
   Caddy `www.habitpaw.app` isteklerini kalıcı olarak `https://habitpaw.app` adresine yönlendirir ve tüm alan adları için Let's Encrypt HTTPS sertifikasını otomatik alır.

### Alan Adı Alınmadan Önce Geçici HTTPS (`sslip.io`)

Özel alan adı henüz hazır değilse geçici HTTPS ve statik site testi için `sslip.io` alan adını kullanabilirsiniz:

```bash
./deploy/deploy.sh --bootstrap --domains "92-5-114-10.sslip.io" --web
```

> **Geçiş dönemi IP bloğu:** `deploy/caddy/habitpaw.caddy` içindeki `http://92.5.114.10` bloğu mevcut mobil derlemelerin kesintisiz çalışması için yalnızca `/api/*` yolunu proxy'leyecek şekilde korunur.

---

## 2. Destek E-postası Yönlendirme (`destek@habitpaw.app`)

Yasal sayfalarda ve hesap silme sayfasında yer alan `destek@habitpaw.app` adresi için gelen iletileri kendi e-postanıza yönlendirmek üzere **Cloudflare Email Routing** kullanabilirsiniz:

1. Alan adını Cloudflare DNS'e bağlayın.
2. **Email → Email Routing** bölümünden servisi etkinleştirin (gerekli MX ve TXT kayıtları Cloudflare tarafından otomatik eklenir).
3. Özel adres olarak `destek@habitpaw.app` tanımlayıp hedef e-posta adresinizi doğrulayın.

---

## 3. Parola Sıfırlama İçin SMTP Ayarları (`.env`)

Parola sıfırlama e-postalarının (`POST /api/auth/forgot-password`) gönderilebilmesi için sunucudaki `/home/ubuntu/HabitPaw/backend/.env` dosyasına aşağıdaki ortam değişkenlerini **elle** ekleyin (ör. **Resend** veya **Brevo** SMTP bilgileriyle):

```env
SMTP_HOST=smtp.resend.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=resend
SMTP_PASS=<saglayicidan-alinan-smtp-parolasi>
MAIL_FROM="HabitPaw <destek@habitpaw.app>"
```

Değişkenleri ekledikten sonra yalnızca `habitpaw-backend` sürecini yeniden yükleyin:

```bash
source ~/.nvm/nvm.sh
pm2 reload habitpaw-backend --update-env
```

---

## 4. Düzenli Deploy ve Yeni Bayraklar

Sonraki güncellemeler için:

```bash
./deploy/deploy.sh
```

Kullanılabilir bayraklar ve ortam değişkenleri:
- `--dry-run`: Sunucuya SSH bağlantısı kurmadan ve hiçbir değişiklik yapmadan çalışacak adımları yazdırır.
- `--skip-build`: Lokal `npm ci` + `prisma generate` + `npm run build` adımını atlar (mevcut `backend/dist/` kullanılır).
- `--bootstrap`: Sunucuda `deploy/server-bootstrap.sh` adımını çalıştırır (`/var/www/habitpaw` + `downloads/`, Caddy şablonu, yalnızca `habitpaw-backend-*.log` dosyalarını hedefleyen `/etc/logrotate.d/habitpaw-pm2` `10M`/`14` gün/sıkıştırma kuralı, günlük `03:30` `pg_dump` cron).
- `--web`: `web/` klasörünü sunucudaki `/var/www/habitpaw/` dizinine eşitler (`downloads/` klasörü korunur, silinmez).
- `--apk <yol>`: Belirtilen Android APK dosyasını `/var/www/habitpaw/downloads/habitpaw-latest.apk` olarak yükler.
- `--domains "<liste>"`: Boşlukla ayrılmış alan adı listesini (`HABITPAW_DOMAINS`) bootstrap'a iletir ve genel sağlık kontrolü URL'sini günceller.
- `HABITPAW_SSH_KEY`, `HABITPAW_SSH_HOST`, `HABITPAW_SSH_USER`, `HABITPAW_REMOTE_DIR`, `HABITPAW_WEB_DIR`, `HABITPAW_DOMAINS`, `HABITPAW_SMOKE`: Varsayılan bağlantı, dizin ve deploy sonrası duman testi (`HABITPAW_SMOKE=1`) ayarlarını geçersiz kılar.

Örnekler:
```bash
# Alan adı + HTTPS + statik site ile tam ilk kurulum
./deploy/deploy.sh --bootstrap --domains "habitpaw.app www.habitpaw.app" --web

# Yalnızca yeni bir APK yayınlama ile birlikte backend + web güncelleme
./deploy/deploy.sh --web --apk ./mobile/habitpaw.apk

# Güvenli plan önizlemesi
./deploy/deploy.sh --dry-run --web --domains "habitpaw.app www.habitpaw.app"
```

---

## 5. Geri Alma (Rollback)

`deploy.sh`, yeni derlemeyi önce `dist.next/` dizinine yükler; `npm ci`, `prisma generate`, **migration öncesi otomatik veritabanı yedeği** (`backups/pre-migrate-<UTC-ts>.sql.gz`) ve `prisma migrate deploy` başarıyla tamamlandıktan sonra önceki derlemeyi `/home/ubuntu/HabitPaw/backend/dist.prev` olarak saklayıp `dist.next` → `dist` geçişini yapar.

PM2 reload sonrası yerel sağlık kontrolü (`http://127.0.0.1:3002/api/health`, `{"status":"ok","db":"up"}`) başarısız olursa betik son 50 satır PM2 logunu yazdırır ve `dist.prev` mevcutsa otomatik olarak `dist` → `dist.failed-<timestamp>`, `dist.prev` → `dist` taşımasını yapıp `pm2 reload habitpaw-backend --update-env` ile geri alır.

Manuel rollback için:

```bash
ssh -i ~/.ssh/ssh-key-2026-06-12.key -o IdentitiesOnly=yes ubuntu@92.5.114.10
cd /home/ubuntu/HabitPaw/backend
mv dist "dist.failed-$(date -u +%Y%m%dT%H%M%SZ)" && mv dist.prev dist
source ~/.nvm/nvm.sh
pm2 reload habitpaw-backend --update-env
curl -fsS http://127.0.0.1:3002/api/health
```

---

## 6. Loglar ve Durum Kontrolü

Sunucuda yalnızca `habitpaw-backend` loglarını ve durumunu inceleyin:

```bash
source ~/.nvm/nvm.sh
pm2 status habitpaw-backend
pm2 logs habitpaw-backend --lines 100
```

Caddy erişim ve sistem logları:

```bash
sudo tail -n 100 /var/log/caddy/habitpaw-access.log
sudo journalctl -u caddy -n 100 --no-pager
```

`habitpaw-backend` PM2 log rotasyonu (Harmony'ye ait PM2 süreçlerini etkilememek için global `pm2-logrotate` modülü yerine yalnızca `/home/ubuntu/.pm2/logs/habitpaw-backend-*.log` dosyalarını hedefleyen `/etc/logrotate.d/habitpaw-pm2` kuralı kullanılır: `daily`, `rotate 14`, `maxsize 10M`, `compress`, `delaycompress`, `copytruncate`, `su ubuntu ubuntu`):

```bash
sudo logrotate -d /etc/logrotate.d/habitpaw-pm2
```

---

## 7. Veritabanı Yedekleme ve Geri Yükleme

Bootstrap iki otomatik yedekleme katmanı kurar:
- **Günlük cron yedeği:** Her gece `03:30`'da `/home/ubuntu/HabitPaw/backups/daily-YYYYMMDD.sql.gz` oluşturulur; 14 günden eski günlük yedekler otomatik silinir.
- **Migration öncesi yedek:** Her `deploy.sh` çalıştırmasında `prisma migrate deploy` öncesi `/home/ubuntu/HabitPaw/backups/pre-migrate-<UTC-ts>.sql.gz` alınır; son 10 adet korunur.

Manuel yedek almak için:

```bash
sudo -u postgres pg_dump habitpaw | gzip -c > "/home/ubuntu/HabitPaw/backups/manual-$(date +%Y%m%dT%H%M%S).sql.gz"
```

Sıkıştırılmış `.sql.gz` yedeğinden geri yüklemek için (dikkat: mevcut veritabanı içeriğinin üzerine yazar; işlem öncesi `habitpaw-backend` sürecini durdurup sonra tekrar başlatmanız önerilir):

```bash
source ~/.nvm/nvm.sh
pm2 stop habitpaw-backend
sudo -u postgres dropdb --if-exists habitpaw
sudo -u postgres createdb -O habitpaw habitpaw
gunzip -c /home/ubuntu/HabitPaw/backups/daily-YYYYMMDD.sql.gz | sudo -u postgres psql -v ON_ERROR_STOP=1 habitpaw
pm2 start habitpaw-backend
```

---

## 8. Deploy Sonrası Duman Testi

Canlı veya yerel API'yi uçtan uca (kayıt, profil, alışkanlık, ödül, mağaza, ilerleme, token rotasyonu, parola sıfırlama talebi, veri dışa aktarma ve hesap silme) tek komutla doğrulamak için bağımlılıksız `deploy/smoke-test.mjs` betiğini çalıştırın:

```bash
node deploy/smoke-test.mjs https://habitpaw.app/api
```

Deploy sırasında otomatik çalıştırmak için `HABITPAW_SMOKE=1` verin (hata ayıklama için hesabı silmeden bırakmak isterseniz betiği doğrudan `--keep` ile çağırın):

```bash
HABITPAW_SMOKE=1 ./deploy/deploy.sh --domains "habitpaw.app www.habitpaw.app"
```

Beklenen çıktı örneği:

```text
✓ health (18ms)
✓ auth/register (92ms)
✓ auth/me (24ms)
✓ habits/create-and-today (21ms)
✓ habits/complete-reward-coins (34ms)
✓ shop/purchase-and-equip (atlandı: bakiye yetersiz) (10ms)
✓ progress-and-streak (19ms)
✓ auth/refresh-rotation (104ms)
✓ auth/forgot-password (503 PASSWORD_RESET_UNAVAILABLE) (11ms)
✓ auth/me/export (22ms)
✓ auth/delete-me (96ms)
```
