#!/usr/bin/env bash
set -euo pipefail

# Automated daily PostgreSQL backup for MBG SafeTrace Docker stack
BACKUP_DIR="${BACKUP_DIR:-/opt/mbg-safetrace/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
CONTAINER_NAME="${DB_CONTAINER:-mbg-safetrace-db-1}"

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

DB_USER="${POSTGRES_USER:-safetrace}"
DB_NAME="${POSTGRES_DB:-safetrace}"

mkdir -p "$BACKUP_DIR"
OUT_FILE="$BACKUP_DIR/safetrace_${TIMESTAMP}.sql.gz"

echo "[INFO] Dumping PostgreSQL database '$DB_NAME'..."
docker exec "$CONTAINER_NAME" pg_dump -U "$DB_USER" "$DB_NAME" | gzip > "$OUT_FILE"

echo "[OK] Backup saved: $OUT_FILE"

# Prune backups older than RETENTION_DAYS
find "$BACKUP_DIR" -name "safetrace_*.sql.gz" -type f -mtime +"$RETENTION_DAYS" -delete
echo "[OK] Old backups (> ${RETENTION_DAYS} days) cleaned up."
