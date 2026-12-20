#!/usr/bin/env bash
# Idempotently installs a daily 02:00 AM IST (20:30 UTC) database backup cron job and logrotate
# policy on the production Linux VM so backups run automatically even when no deployments occur.
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
CRON_FILE="/etc/cron.d/xconnect-backup"
LOGROTATE_FILE="/etc/logrotate.d/xconnect-backup"

if [ ! -d /etc/cron.d ]; then
  echo "Skipping backup cron install (/etc/cron.d not present on this host)."
  exit 0
fi

SUDO=""
if [ "$(id -u)" -ne 0 ]; then
  if command -v sudo >/dev/null 2>&1 && sudo -n true 2>/dev/null; then
    SUDO="sudo"
  else
    echo "Skipping backup cron install (non-root without passwordless sudo)."
    exit 0
  fi
fi

$SUDO tee "$CRON_FILE" >/dev/null <<EOF
# Managed by xConnectGen2 scripts/install-backup-cron.sh — runs daily at 20:30 UTC (02:00 AM IST)
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
30 20 * * * root flock -n /tmp/xconnect-backup.lock "${PROJECT_DIR}/scripts/backup.sh" >> /var/log/xconnect-backup.log 2>&1
EOF
$SUDO chmod 644 "$CRON_FILE"

if [ -d /etc/logrotate.d ]; then
  $SUDO tee "$LOGROTATE_FILE" >/dev/null <<'EOF'
/var/log/xconnect-backup.log {
    weekly
    rotate 8
    compress
    missingok
    notifempty
    create 0600 root root
}
EOF
  $SUDO chmod 644 "$LOGROTATE_FILE"
fi

echo "Installed daily 02:00 IST backup schedule at ${CRON_FILE}."
