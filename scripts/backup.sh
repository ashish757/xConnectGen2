#!/usr/bin/env bash
# Logical backup of the whole database with verification, local retention, optional AES-256
# encryption, and offsite replication to Azure Blob Storage (SAS URL) and/or S3 / Cloudflare R2.
#
# Run on the VM from the project directory (or automatically via /etc/cron.d/xconnect-backup at 02:00 IST):
#   ./scripts/backup.sh
#
# Optional env (in .env):
#   BACKUP_DIR (default ./backups), BACKUP_KEEP (default 14)
#   BACKUP_PASSPHRASE (encrypts offsite archive with AES-256-CBC PBKDF2 600k iterations)
#   BACKUP_AZURE_SAS_URL (https://<acct>.blob.core.windows.net/<container>?<write-sas>)
#   BACKUP_S3_URI (s3://bucket/prefix) + optional BACKUP_S3_ENDPOINT_URL
set -euo pipefail

cd "$(dirname "$0")/.."

if [ -f .env ]; then
  # shellcheck disable=SC1091
  set -a; . ./.env; set +a
fi

BACKUP_DIR="${BACKUP_DIR:-./backups}"
BACKUP_KEEP="${BACKUP_KEEP:-14}"
DB_USER="${DB_USER:-xconnect_user}"
DB_NAME="${DB_NAME:-xconnect}"

if [ "$(id -u)" -eq 0 ]; then
  DEFAULT_DC="docker compose"
else
  DEFAULT_DC="sudo docker compose"
fi
DC_CMD="${DC:-$DEFAULT_DC}"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$BACKUP_DIR/${DB_NAME}_${TIMESTAMP}.dump"
ENC_FILE=""
cleanup() {
  [ -n "$ENC_FILE" ] && rm -f "$ENC_FILE" || true
}
trap cleanup EXIT

echo "[$(date -u +%FT%TZ)] Backing up ${DB_NAME} -> ${FILE}"
$DC_CMD exec -T postgres pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc > "$FILE"

# Verify the archive TOC is readable; delete it and fail fast if corrupt.
if ! $DC_CMD exec -T postgres pg_restore --list < "$FILE" > /dev/null; then
  echo "ERROR: backup verification failed, removing $FILE" >&2
  rm -f "$FILE"
  exit 1
fi
chmod 600 "$FILE"
echo "Local backup verified OK ($(du -h "$FILE" | cut -f1))"

# Prepare offsite upload artifact (encrypt with AES-256-CBC PBKDF2 if BACKUP_PASSPHRASE is configured).
UPLOAD_FILE="$FILE"
if [ -n "${BACKUP_PASSPHRASE:-}" ] && { [ -n "${BACKUP_AZURE_SAS_URL:-}" ] || [ -n "${BACKUP_S3_URI:-}" ]; }; then
  ENC_FILE="${FILE}.enc"
  openssl enc -aes-256-cbc -salt -pbkdf2 -iter 600000 \
    -in "$FILE" -out "$ENC_FILE" -pass env:BACKUP_PASSPHRASE
  chmod 600 "$ENC_FILE"
  UPLOAD_FILE="$ENC_FILE"
fi

# Offsite Target 1: Azure Blob Storage via container write SAS URL (zero Azure CLI needed)
if [ -n "${BACKUP_AZURE_SAS_URL:-}" ]; then
  CONTAINER_BASE="${BACKUP_AZURE_SAS_URL%%\?*}"
  CONTAINER_BASE="${CONTAINER_BASE%/}"
  SAS_QUERY="${BACKUP_AZURE_SAS_URL#*\?}"
  if [ "$SAS_QUERY" = "$BACKUP_AZURE_SAS_URL" ] || [ -z "$SAS_QUERY" ]; then
    echo "ERROR: BACKUP_AZURE_SAS_URL must contain a query SAS token (?sv=...)" >&2
    exit 1
  fi
  BLOB_NAME="$(basename "$UPLOAD_FILE")"
  echo "Uploading offsite backup to Azure Blob Storage (${BLOB_NAME})..."
  curl -fsSL --retry 3 --retry-delay 5 -X PUT \
    -H "x-ms-blob-type: BlockBlob" \
    --upload-file "$UPLOAD_FILE" \
    "${CONTAINER_BASE}/${BLOB_NAME}?${SAS_QUERY}" >/dev/null
  echo "Offsite Azure Blob upload OK (${BLOB_NAME})"
fi

# Offsite Target 2: AWS S3 / Cloudflare R2 / S3-compatible bucket
if [ -n "${BACKUP_S3_URI:-}" ]; then
  S3_DEST="${BACKUP_S3_URI%/}/$(basename "$UPLOAD_FILE")"
  echo "Uploading offsite backup to S3/R2 (${S3_DEST})..."
  if command -v aws >/dev/null 2>&1; then
    if [ -n "${BACKUP_S3_ENDPOINT_URL:-}" ]; then
      aws s3 cp "$UPLOAD_FILE" "$S3_DEST" --endpoint-url "$BACKUP_S3_ENDPOINT_URL" --only-show-errors
    else
      aws s3 cp "$UPLOAD_FILE" "$S3_DEST" --only-show-errors
    fi
  elif command -v rclone >/dev/null 2>&1; then
    rclone copyto "$UPLOAD_FILE" "$S3_DEST"
  else
    echo "ERROR: BACKUP_S3_URI is configured, but neither 'aws' nor 'rclone' CLI is installed." >&2
    exit 1
  fi
  echo "Offsite S3/R2 upload OK"
fi

# Local retention: keep the newest N verified dumps on disk.
ls -1t "$BACKUP_DIR"/*.dump 2>/dev/null | tail -n +"$((BACKUP_KEEP + 1))" | xargs -r rm -f
echo "Retained local backups: $(ls -1 "$BACKUP_DIR"/*.dump 2>/dev/null | wc -l)"
