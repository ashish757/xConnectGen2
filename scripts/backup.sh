#!/usr/bin/env bash
# Logical backup of the whole database with verification and retention.
# Run on the VM from the project directory:   scripts/backup.sh
# Env (optional): BACKUP_DIR (default ./backups), BACKUP_KEEP (default 14)
set -euo pipefail

cd "$(dirname "$0")/.."
BACKUP_DIR="${BACKUP_DIR:-./backups}"
BACKUP_KEEP="${BACKUP_KEEP:-14}"
DB_USER="${DB_USER:-xconnect_user}"
DB_NAME="${DB_NAME:-xconnect}"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
FILE="$BACKUP_DIR/${DB_NAME}_$(date -u +%Y%m%dT%H%M%SZ).dump"

echo "Backing up ${DB_NAME} -> ${FILE}"
${DC:-docker compose} exec -T postgres pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc > "$FILE"

# Verify the archive is readable; delete it and fail if not.
if ! ${DC:-docker compose} exec -T postgres pg_restore --list < "$FILE" > /dev/null; then
  echo "ERROR: backup verification failed, removing $FILE" >&2
  rm -f "$FILE"
  exit 1
fi
chmod 600 "$FILE"
echo "Backup OK ($(du -h "$FILE" | cut -f1))"

# Retention: keep the newest N.
ls -1t "$BACKUP_DIR"/*.dump 2>/dev/null | tail -n +"$((BACKUP_KEEP + 1))" | xargs -r rm -f
echo "Retained: $(ls -1 "$BACKUP_DIR"/*.dump | wc -l) backup(s)"
