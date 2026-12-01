# HabitPaw Backend — Sunucu ve Deploy Kılavuzu

Bu kılavuz, HabitPaw NestJS backend servisinin `92.5.114.10` Ubuntu 22.04 sunucusuna kurulumu, güncellenmesi, geri alınması ve bakımı içindir.

> **Önemli — Aynı sunucudaki diğer servisler:**
> Sunucuda Harmony projesine ait `harmony-backend` (PM2, port `3000`) ve `pgbouncer` (port `3001`) çalışmaktadır.
> Bu servislere **asla** dokunmayın (`pm2 stop/restart/delete all` çalıştırmayın); yalnızca `habitpaw-backend` adını hedefleyin.

---

## Sunucu Mimarisi Özeti

- **Uygulama dizini:** `/home/ubuntu/HabitPaw/backend`
- **PM2 süreci:** `habitpaw-backend` (`fork` modu, 1 instance, `dist/main.js`, bellek limiti `300M`)
- **Uygulama portu:** `127.0.0.1:3002` (`/api/*` ön eki)
- **Veritabanı:** Yerel PostgreSQL 14 (`127.0.0.1:5432`), `habitpaw` rolü ve `habitpaw` veritabanı
- **Reverse proxy:** Caddy 2 (`/etc/caddy/sites/habitpaw.caddy`, `/etc/caddy/Caddyfile` içindeki `import /etc/caddy/sites/*.caddy` satırı ile yüklenir)

---

## Gizli Bilgiler ve `.env` Güvenliği

- Veritabanı parolası (`DATABASE_URL`) ve `JWT_SECRET` **ilk kurulumda sunucu üzerinde üretilir** (`openssl`) ve yalnızca sunucudaki `/home/ubuntu/HabitPaw/backend/.env` dosyasına (`chmod 600`) yazılır.
- Bu gizli değerler hiçbir zaman repoya, lokal makineye veya terminal çıktılarına yazılmaz.
- Hiçbir AI sağlayıcı anahtarı sunucuda tutulmaz (BYOK mimarisi: kullanıcılar kendi anahtarlarını mobil uygulamada saklar).

---

## 1. İlk Kurulum ve İlk Deploy

Önkoşullar:
- SSH anahtarı `~/.ssh/ssh-key-2026-06-12.key` (veya `HABITPAW_SSH_KEY` ile özel yol)
- Repodaki `backend/package-lock.json` güncel olmalı

İlk kurulumu ve ilk deploy'u tek komutla başlatın (herhangi bir dizinden çalıştırılabilir):

```bash
./deploy/deploy.sh --bootstrap
```

`--bootstrap` bayrağı önce sunucuda `deploy/server-bootstrap.sh` betiğini çalıştırarak şunları yapar:
1. PostgreSQL 14 üzerinde `habitpaw` rolünü ve veritabanını oluşturur.
2. `/home/ubuntu/HabitPaw/backend/.env` dosyasını yoksa güvenli parolalarla üretir (varsa üzerine yazmaz, yalnızca eksik varsayılan anahtarları ekler).
3. `/etc/caddy/sites/habitpaw.caddy` dosyasını kurar, `/etc/caddy/Caddyfile` içine gerekirse `import /etc/caddy/sites/*.caddy` satırını ekler, `caddy validate` çalıştırır ve Caddy'yi yeniden yükler.

Ardından lokalde `backend/` derlenir, yalnızca üretim dosyaları yüklenir (`dist/`, `package*.json`, `prisma/`, `ecosystem.config.cjs`), sunucuda `npm ci --omit=dev`, `prisma migrate deploy`, `pm2 startOrReload` ve sağlık kontrolleri çalışır.

---

## 2. Düzenli Deploy

Sonraki tüm güncellemeler için:

```bash
./deploy/deploy.sh
```

Faydalı bayraklar ve ortam değişkenleri:
- `--dry-run`: Hiçbir değişiklik yapmadan çalışacak adımları yazdırır.
- `--skip-build`: Lokal `npm ci` + `prisma generate` + `npm run build` adımını atlar (mevcut `backend/dist/` kullanılır).
- `--bootstrap`: Sunucu bootstrap adımını yeniden çalıştırır (idempotenttir).
- `HABITPAW_SSH_KEY`, `HABITPAW_SSH_HOST`, `HABITPAW_SSH_USER`, `HABITPAW_REMOTE_DIR`: Varsayılan bağlantı ve dizin ayarlarını geçersiz kılar.

---

## 3. Geri Alma (Rollback)

`deploy.sh`, yeni derlemeyi önce `dist.next/` dizinine yükler; yalnızca `npm ci`, `prisma generate` ve `prisma migrate deploy` başarıyla tamamlandıktan sonra önceki derlemeyi `/home/ubuntu/HabitPaw/backend/dist.prev` olarak saklayıp `dist.next` -> `dist` geçişini yapar. PM2 reload sonrası yerel sağlık kontrolü (`http://127.0.0.1:3002/api/health`) başarısız olursa betik son 50 satır PM2 logunu yazdırır ve `dist.prev` mevcutsa otomatik olarak `dist` -> `dist.failed-<timestamp>`, `dist.prev` -> `dist` taşımasını yapıp `pm2 reload habitpaw-backend --update-env` ile geri alır.

Deploy başarılı olduktan sonra sonradan bir sorun fark edilirse manuel rollback için sunucuda `dist.prev` dizinini geri alıp yalnızca `habitpaw-backend` sürecini reload edin:

```bash
ssh -i ~/.ssh/ssh-key-2026-06-12.key -o IdentitiesOnly=yes ubuntu@92.5.114.10
cd /home/ubuntu/HabitPaw/backend
mv dist "dist.failed-$(date -u +%Y%m%dT%H%M%SZ)" && mv dist.prev dist
source ~/.nvm/nvm.sh
pm2 reload habitpaw-backend --update-env
curl -fsS http://127.0.0.1:3002/api/health
```

> **Not:** Rollback veritabanı migration'larını otomatik geri almaz. Geri alınan sürüm yeni şema ile uyumsuz bir migration içeriyorsa önce veritabanı yedeğinden veya kontrollü SQL ile şema durumunu doğrulayın.

---

## 4. Loglar ve Durum Kontrolü

Sunucuda yalnızca `habitpaw-backend` loglarını ve durumunu inceleyin:

```bash
source ~/.nvm/nvm.sh
pm2 status habitpaw-backend
pm2 logs habitpaw-backend --lines 100
```

PM2 varsayılan log dosyaları:
- `~/.pm2/logs/habitpaw-backend-out.log`
- `~/.pm2/logs/habitpaw-backend-error.log`

Caddy logları:

```bash
sudo journalctl -u caddy -n 100 --no-pager
```

---

## 5. İleride Domain ve Otomatik HTTPS'e Geçiş

Şu anda Caddy `http://92.5.114.10` üzerinde HTTP ile hizmet vermektedir. Bir alan adına (ör. `habitpaw.harmony.engineer`) geçmek için:

1. Alan adının DNS **A** kaydını `92.5.114.10` adresine yönlendirin.
2. `deploy/caddy/habitpaw.caddy` dosyasında (ve sunucudaki `/etc/caddy/sites/habitpaw.caddy` içinde) `http://92.5.114.10` satırını `http://` öneki olmadan alan adıyla değiştirin:
   ```caddyfile
   habitpaw.harmony.engineer {
   	encode zstd gzip
   	reverse_proxy 127.0.0.1:3002
   }
   ```
3. Sunucuda yapılandırmayı doğrulayıp Caddy'yi yeniden yükleyin (Caddy Let's Encrypt sertifikasını otomatik alır ve yeniler):
   ```bash
   sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
   sudo systemctl reload caddy
   ```
4. Mobil istemcide `mobile/.env` içindeki `EXPO_PUBLIC_API_BASE_URL` değerini `https://habitpaw.harmony.engineer/api` olarak güncelleyin.

---

## 6. Veritabanı Yedekleme

Sunucuda PostgreSQL 14 `habitpaw` veritabanının yedeğini almak için:

```bash
sudo -u postgres pg_dump -Fc habitpaw > "/home/ubuntu/habitpaw_$(date +%F_%H%M).dump"
```

Yedekten geri yükleme örneği (dikkat: hedef veritabanındaki mevcut veriyi değiştirir):

```bash
sudo -u postgres pg_restore -d habitpaw --clean --if-exists /home/ubuntu/habitpaw_YYYY-MM-DD_HHMM.dump
```
