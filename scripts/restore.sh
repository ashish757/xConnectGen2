#!/usr/bin/env bash
# Restore a verified pg_dump custom-format archive created by scripts/backup.sh.
# Usage: scripts/restore.sh <path-to-backup.dump> [--yes]
set -Eeuo pipefail

cd "$(dirname "$0")/.."

BACKUP_FILE="${1:-}"
AUTO_YES="${2:-}"

if [ -z "$BACKUP_FILE" ] || [ ! -f "$BACKUP_FILE" ]; then
  echo "Usage: $0 <path-to-backup.dump> [--yes]" >&2
  echo "Available backups:" >&2
  ls -1t ./backups/*.dump 2>/dev/null || echo "  (none found in ./backups)" >&2
  exit 1
fi

if [ -f .env ]; then
  # shellcheck disable=SC1091
  set -a; . ./.env; set +a
fi

DB_USER="${DB_USER:-xconnect_user}"
DB_NAME="${DB_NAME:-xconnect}"
DC_CMD="${DC:-sudo docker compose}"

echo "=== 1/4 Verifying backup archive: $BACKUP_FILE ==="
if ! $DC_CMD exec -T postgres pg_restore --list < "$BACKUP_FILE" > /dev/null; then
  echo "ERROR: backup archive is corrupt or unreadable. Aborting restore." >&2
  exit 1
fi

if [ "$AUTO_YES" != "--yes" ]; then
  echo "WARNING: This will overwrite database '${DB_NAME}' with '${BACKUP_FILE}'."
  read -r -p "Type 'RESTORE' to continue: " CONFIRM
  [ "$CONFIRM" = "RESTORE" ] || { echo "Aborted."; exit 1; }
fi

echo "=== 2/4 Stopping application containers ==="
$DC_CMD stop nginx gateway admin-gateway academic-service quiz-service user-service auth-service || true

echo "=== 3/4 Restoring database '${DB_NAME}' ==="
$DC_CMD exec -T postgres pg_restore -U "$DB_USER" -d "$DB_NAME" --clean --if-exists --no-owner < "$BACKUP_FILE"

echo "=== 4/4 Starting stack ==="
$DC_CMD up -d --no-build
echo "=== RESTORE COMPLETE ==="
