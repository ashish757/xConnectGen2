#!/usr/bin/env bash
# Production deploy, run ON the VM by CI (or by hand):   scripts/deploy.sh <image-tag>
#
# Flow: pull images -> backup DB -> start postgres -> run migrations -> replace containers -> wait healthy -> smoke test.
# On any failure after the pull it rolls the containers back to the previously deployed tag.
#
# Needs in ./.env : DB_PASSWORD (required), IMAGE_PREFIX, TAG (maintained by this script)
set -Eeuo pipefail

cd "$(dirname "$0")/.."

NEW_TAG="${1:?usage: deploy.sh <image-tag>}"
[ -f .env ] || { echo "ERROR: .env missing (needs DB_PASSWORD)"; exit 1; }

# shellcheck disable=SC1091
set -a; . ./.env; set +a
IMAGE_PREFIX="${IMAGE_PREFIX:?IMAGE_PREFIX missing in .env}"
DB_PASSWORD="${DB_PASSWORD:?DB_PASSWORD missing in .env}"
PREV_TAG="${TAG:-}"
MIGRATIONS_RAN="false"

# Percent-encode DB_PASSWORD so special characters (@ : / # ? %) never break Prisma DATABASE_URL.
if command -v python3 >/dev/null 2>&1; then
  DB_PASSWORD_ENC="$(python3 -c 'import os, urllib.parse; print(urllib.parse.quote(os.environ["DB_PASSWORD"], safe=""))')"
else
  DB_PASSWORD_ENC="$DB_PASSWORD"
fi

dc() {
  sudo env TAG="$ACTIVE_TAG" IMAGE_PREFIX="$IMAGE_PREFIX" DB_PASSWORD_ENC="$DB_PASSWORD_ENC" docker compose "$@"
}
ACTIVE_TAG="$NEW_TAG"
export DC="sudo env TAG=$NEW_TAG IMAGE_PREFIX=$IMAGE_PREFIX DB_PASSWORD_ENC=$DB_PASSWORD_ENC docker compose"   # used by backup.sh

EXPECTED_SERVICES=(
  postgres
  auth-service
  user-service
  quiz-service
  academic-service
  gateway
  admin-gateway
  nginx
)

wait_service_healthy() {
  local svc="$1"
  local timeout_sec="${2:-90}"
  local deadline=$((SECONDS + timeout_sec))
  while [ "$SECONDS" -lt "$deadline" ]; do
    local line
    line="$(dc ps --format '{{.Service}} {{.State}} {{.Health}}' "$svc" 2>/dev/null || true)"
    if echo "$line" | grep -qE "^${svc} running healthy$"; then
      return 0
    fi
    sleep 3
  done
  echo "Service '$svc' did not become healthy within ${timeout_sec}s:"
  dc ps "$svc" || true
  return 1
}

wait_healthy() {
  local deadline=$((SECONDS + 180))
  while [ "$SECONDS" -lt "$deadline" ]; do
    local all_ok="true"
    local ps_out
    ps_out="$(dc ps --format '{{.Service}} {{.State}} {{.Health}}')"
    for svc in "${EXPECTED_SERVICES[@]}"; do
      if ! echo "$ps_out" | grep -qE "^${svc} running healthy$"; then
        all_ok="false"
        break
      fi
    done
    if [ "$all_ok" = "true" ]; then
      return 0
    fi
    sleep 5
  done
  echo "Containers not healthy in time:"
  dc ps
  return 1
}

smoke() {
  curl -sf http://localhost/healthz            > /dev/null || { echo "smoke: nginx failed"; return 1; }
  curl -sf http://localhost/api/health         > /dev/null || { echo "smoke: public gateway failed"; return 1; }
  curl -sf http://localhost/admin-api/health   > /dev/null || { echo "smoke: admin gateway failed"; return 1; }
}

rollback() {
  trap - ERR
  set +e
  echo "!!! Deploy failed. Rolling back to '${PREV_TAG:-<none>}'"
  if [ "$MIGRATIONS_RAN" = "true" ]; then
    echo "NOTE: Database migrations already ran for $NEW_TAG. If the rollback fails due to schema changes, restore the latest pre-deploy backup in ./backups/."
  fi
  if [ -n "$PREV_TAG" ] && [ "$PREV_TAG" != "$NEW_TAG" ]; then
    ACTIVE_TAG="$PREV_TAG"
    dc up -d --remove-orphans --no-build || true
    wait_healthy && echo "Rollback complete: running '$PREV_TAG'." || echo "Rollback did not reach healthy state. Manual action needed."
  else
    echo "No previous tag recorded; nothing to roll back to."
  fi
}

echo "=== 1/6 Pull images (tag: $NEW_TAG) ==="
dc --profile migrate pull --quiet

trap rollback ERR

echo "=== 2/6 Backup database ==="
if dc ps --status running --services | grep -q '^postgres$'; then
  ./scripts/backup.sh
else
  echo "Postgres not running yet (first deploy): skipping backup."
fi

echo "=== 3/6 Start database ==="
dc up -d --no-build postgres
wait_service_healthy postgres 90

echo "=== 4/6 Run migrations ==="
dc --profile migrate run --rm migrations
MIGRATIONS_RAN="true"

echo "=== 5/6 Replace containers ==="
dc up -d --remove-orphans --no-build

echo "=== 6/6 Verify ==="
wait_healthy
smoke

trap - ERR
# Record the tag that is now live so the next deploy can roll back to it.
grep -v '^TAG=' .env > .env.tmp || true
echo "TAG=$NEW_TAG" >> .env.tmp
mv .env.tmp .env
chmod 600 .env

echo "=== Housekeeping ==="
sudo docker image prune -f > /dev/null || true
sudo docker builder prune -af --filter "until=48h" > /dev/null || true
echo "=== DEPLOYED $NEW_TAG (previous: ${PREV_TAG:-none}) ==="
