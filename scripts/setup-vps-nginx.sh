#!/usr/bin/env bash
set -euo pipefail

DOMAIN="${1:-mbg.humblee.shop}"
REPO_DIR="${REPO_DIR:-$(pwd)}"

echo "=== MBG SafeTrace VPS Setup ($DOMAIN) ==="

if [ ! -f "$REPO_DIR/docker-compose.yml" ]; then
  echo "Error: jalankan script ini dari dalam folder repo mbg-safetrace."
  exit 1
fi

if [ ! -f "$REPO_DIR/.env" ]; then
  cp "$REPO_DIR/.env.example" "$REPO_DIR/.env"
  echo "[OK] .env dibuat dari .env.example (ganti password/secret di .env sebelum produksi penuh)."
fi

# Cek apakah port 80 sudah dipakai Nginx di host
if ss -tulpn 2>/dev/null | grep -q ':80 ' || systemctl is-active --quiet nginx; then
  echo "[INFO] Terdeteksi Nginx aktif di VPS. Menggunakan mode Nginx + Certbot (port internal 127.0.0.1:8088)."

  cat > "$REPO_DIR/docker-compose.nginx.yml" <<EOF
services:
  api:
    ports: !reset []
    environment:
      CORS_ORIGINS: https://${DOMAIN}
    restart: unless-stopped
  web:
    ports: !override
      - "127.0.0.1:8088:80"
    restart: unless-stopped
  db:
    ports: !reset []
    restart: unless-stopped
  redis:
    ports: !reset []
    restart: unless-stopped
  minio:
    ports: !reset []
    restart: unless-stopped
EOF

  docker compose -f "$REPO_DIR/docker-compose.yml" -f "$REPO_DIR/docker-compose.nginx.yml" up -d --build

  NGINX_CONF="/etc/nginx/sites-available/${DOMAIN}"
  if [ ! -d /etc/nginx/sites-available ]; then
    NGINX_CONF="/etc/nginx/conf.d/${DOMAIN}.conf"
  fi

  sudo tee "$NGINX_CONF" > /dev/null <<EOF
server {
    listen 80;
    server_name ${DOMAIN};

    client_max_body_size 15M;

    location / {
        proxy_pass http://127.0.0.1:8088;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF

  if [ -d /etc/nginx/sites-enabled ]; then
    sudo ln -sf "$NGINX_CONF" "/etc/nginx/sites-enabled/${DOMAIN}"
  fi

  sudo nginx -t
  sudo systemctl reload nginx

  if command -v certbot >/dev/null 2>&1; then
    echo "[INFO] Menjalankan Certbot untuk HTTPS ${DOMAIN}..."
    sudo certbot --nginx -d "${DOMAIN}" --non-interactive --agree-tos --register-unsafely-without-email --redirect || {
      echo "[WARN] Certbot otomatis gagal. Jalankan manual: sudo certbot --nginx -d ${DOMAIN}"
    }
  else
    echo "[WARN] certbot belum terpasang. Install lalu jalankan:"
    echo "       sudo apt-get update && sudo apt-get install -y certbot python3-certbot-nginx"
    echo "       sudo certbot --nginx -d ${DOMAIN}"
  fi
else
  echo "[INFO] Port 80/443 kosong. Menjalankan mode Caddy HTTPS otomatis..."
  docker compose -f "$REPO_DIR/docker-compose.yml" -f "$REPO_DIR/docker-compose.prod.yml" up -d --build
fi

echo "=== Selesai! Coba buka https://${DOMAIN} ==="
