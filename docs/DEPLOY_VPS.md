# Panduan Deploy VPS — `mbg.humblee.shop`

Panduan ini menyiapkan **MBG SafeTrace** di VPS Ubuntu/Debian (`43.157.248.83`) dengan HTTPS otomatis (Let's Encrypt via Caddy).

## 1. Persiapan DNS & Firewall
- Pastikan DNS A record `mbg.humblee.shop` → `43.157.248.83` sudah disimpan (status **DNS only** di Cloudflare agar Caddy bisa memverifikasi sertifikat SSL secara langsung).
- Buka port HTTP & HTTPS di firewall VPS:
  ```bash
  sudo ufw allow 80/tcp
  sudo ufw allow 443/tcp
  ```

## 2. Clone Repo & Siapkan `.env`
```bash
git clone https://github.com/angganzcool/mbg-safetrace.git
cd mbg-safetrace
cp .env.example .env
```
Edit `.env` dan ganti nilai password/secret dengan nilai acak yang kuat (`openssl rand -hex 32`):
```bash
nano .env
```
Minimal ubah:
- `POSTGRES_PASSWORD`
- `MINIO_ROOT_PASSWORD`
- `JWT_SECRET`
- `CONTACT_ENCRYPTION_KEY`
- `REQUIRE_AUTH=true` *(ubah ke `true` saat masuk pilot/produksi agar mutasi data & aturan wajib memakai token JWT sesuai peran)*

## 3. Jalankan Stack Produksi (Otomatis Deteksi Nginx / Caddy)
Jika VPS Anda sudah memiliki Nginx aktif (atau masih kosong), cukup jalankan script otomatis berikut:
```bash
bash scripts/setup-vps-nginx.sh mbg.humblee.shop
```

Atau jika ingin menjalankan mode Caddy secara manual (ketika port 80/443 kosong):
```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

## 4. Verifikasi
- Cek status container:
  ```bash
  docker compose -f docker-compose.yml -f docker-compose.prod.yml ps
  ```
- Buka di browser:
  - Aplikasi Web: `https://mbg.humblee.shop`
  - Healthcheck API: `https://mbg.humblee.shop/health`
  - Dokumentasi API: `https://mbg.humblee.shop/v1/batches`

> **Catatan Cloudflare:** Jika nanti Anda mengaktifkan *Proxy (awan oranye)* di Cloudflare, pastikan mode SSL/TLS di Cloudflare disetel ke **Full (strict)**.

## 5. Backup Harian PostgreSQL
Jalankan backup manual atau jadwalkan setiap hari pukul 02:00 WIB lewat `crontab -e`:
```bash
0 2 * * * cd /opt/mbg-safetrace && bash scripts/backup-postgres.sh >> /var/log/mbg-backup.log 2>&1
```
