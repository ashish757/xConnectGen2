#!/usr/bin/env bash
# Restore a verified pg_dump custom-format archive (.dump or encrypted .dump.enc) created by scripts/backup.sh.
# Usage: scripts/restore.sh <path-to-backup.dump[.enc]> [--yes]
set -Eeuo pipefail

cd "$(dirname "$0")/.."

BACKUP_FILE="${1:-}"
AUTO_YES="${2:-}"

if [ -z "$BACKUP_FILE" ] || [ ! -f "$BACKUP_FILE" ]; then
  echo "Usage: $0 <path-to-backup.dump[.enc]> [--yes]" >&2
  echo "Available local backups:" >&2
  ls -1t ./backups/*.dump* 2>/dev/null || echo "  (none found in ./backups)" >&2
  exit 1
fi

if [ -f .env ]; then
  # shellcheck disable=SC1091
  set -a; . ./.env; set +a
fi

DB_USER="${DB_USER:-xconnect_user}"
DB_NAME="${DB_NAME:-xconnect}"

if [ -n "${DB_PASSWORD:-}" ] && command -v python3 >/dev/null 2>&1; then
  DB_PASSWORD_ENC="$(python3 -c 'import os, urllib.parse; print(urllib.parse.quote(os.environ["DB_PASSWORD"], safe=""))')"
else
  DB_PASSWORD_ENC="${DB_PASSWORD:-}"
fi

if [ "$(id -u)" -eq 0 ]; then
  DEFAULT_DC="env DB_PASSWORD_ENC=$DB_PASSWORD_ENC docker compose"
else
  DEFAULT_DC="sudo env DB_PASSWORD_ENC=$DB_PASSWORD_ENC docker compose"
fi
DC_CMD="${DC:-$DEFAULT_DC}"

TMP_DECRYPTED=""
cleanup() {
  [ -n "$TMP_DECRYPTED" ] && rm -f "$TMP_DECRYPTED" || true
}
trap cleanup EXIT

ARCHIVE_TO_RESTORE="$BACKUP_FILE"
if [[ "$BACKUP_FILE" == *.enc ]]; then
  if [ -z "${BACKUP_PASSPHRASE:-}" ]; then
    echo "ERROR: Encrypted archive '$BACKUP_FILE' requires BACKUP_PASSPHRASE in environment or .env" >&2
    exit 1
  fi
  echo "=== Decrypting encrypted archive: $BACKUP_FILE ==="
  TMP_DECRYPTED="$(mktemp ./backups/.restore_XXXXXX.dump)"
  chmod 600 "$TMP_DECRYPTED"
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 \
    -in "$BACKUP_FILE" -out "$TMP_DECRYPTED" -pass env:BACKUP_PASSPHRASE
  ARCHIVE_TO_RESTORE="$TMP_DECRYPTED"
fi

echo "=== 1/4 Verifying backup archive: $BACKUP_FILE ==="
if ! $DC_CMD exec -T postgres pg_restore --list < "$ARCHIVE_TO_RESTORE" > /dev/null; then
  echo "ERROR: backup archive is corrupt or unreadable. Aborting restore." >&2
  exit 1
fi

if [ "$AUTO_YES" != "--yes" ]; then
  echo "WARNING: This will overwrite database '${DB_NAME}' with '${BACKUP_FILE}'."
  read -r -p "Type 'RESTORE' to continue: " CONFIRM
  [ "$CONFIRM" = "RESTORE" ] || { echo "Aborted."; exit 1; }
fi

echo "=== 2/4 Stopping application & edge containers ==="
$DC_CMD stop caddy nginx gateway admin-gateway academic-service quiz-service user-service auth-service || true

echo "=== 3/4 Restoring database '${DB_NAME}' ==="
$DC_CMD exec -T postgres pg_restore -U "$DB_USER" -d "$DB_NAME" --clean --if-exists --no-owner < "$ARCHIVE_TO_RESTORE"

echo "=== 4/4 Starting stack ==="
$DC_CMD up -d --no-build
echo "=== RESTORE COMPLETE ==="
