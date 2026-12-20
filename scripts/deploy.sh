#!/usr/bin/env bash
# Zero-downtime production deploy, run ON the VM by CI (or manually):   scripts/deploy.sh <image-tag>
#
# Flow:
#   1. Pre-flight validate .env & .env.docker secrets
#   2. Pull immutable images from GHCR
#   3. Take verified database backup (+ offsite cloud upload if configured)
#   4. Ensure postgres is up & run Prisma migrations in isolated container
#   5. Zero-downtime rolling replace (scale 1->2, wait new container healthy, drain old with SIGTERM)
#   6. Ensure/reload Caddy TLS edge, verify end-to-end health & SPA shells, install daily backup cron
#
# On any failure after image pull, rolls containers back to PREV_TAG without dropping live traffic.
set -Eeuo pipefail

cd "$(dirname "$0")/.."

NEW_TAG="${1:?usage: deploy.sh <image-tag>}"
chmod +x scripts/*.sh
./scripts/validate-env.sh

# shellcheck disable=SC1091
set -a; . ./.env; set +a
IMAGE_PREFIX="${IMAGE_PREFIX:?IMAGE_PREFIX missing in .env}"
DB_PASSWORD="${DB_PASSWORD:?DB_PASSWORD missing in .env}"
HTTP_PORT="${HTTP_PORT:-80}"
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
export DC="sudo env TAG=$NEW_TAG IMAGE_PREFIX=$IMAGE_PREFIX DB_PASSWORD_ENC=$DB_PASSWORD_ENC docker compose"

ROLLING_SERVICES=(
  auth-service
  user-service
  quiz-service
  academic-service
  gateway
  admin-gateway
  nginx
)

EXPECTED_SERVICES=(
  postgres
  auth-service
  user-service
  quiz-service
  academic-service
  gateway
  admin-gateway
  nginx
  caddy
)

wait_container_healthy() {
  local cid="$1"
  local timeout_sec="${2:-90}"
  local deadline=$((SECONDS + timeout_sec))
  while [ "$SECONDS" -lt "$deadline" ]; do
    local status
    status="$(sudo docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$cid" 2>/dev/null || true)"
    if [ "$status" = "healthy" ]; then
      return 0
    fi
    if [ "$status" = "exited" ] || [ "$status" = "dead" ]; then
      echo "Container '$cid' exited prematurely:"
      sudo docker logs --tail=40 "$cid" || true
      return 1
    fi
    sleep 2
  done
  echo "Container '$cid' did not become healthy within ${timeout_sec}s:"
  sudo docker logs --tail=40 "$cid" || true
  return 1
}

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
    sleep 2
  done
  echo "Service '$svc' did not become healthy within ${timeout_sec}s:"
  dc ps "$svc" || true
  return 1
}

# Zero-downtime scale-up-then-drain replacement for stateless services.
# Keeps the old container serving traffic until the new container passes its healthcheck;
# if the new container fails to become healthy, removes the bad container while old stays live.
rollout_service() {
  local svc="$1"
  local old_ids
  old_ids="$(dc ps -q "$svc" 2>/dev/null | tr '\n' ' ' | xargs || true)"

  if [ -z "$old_ids" ]; then
    echo "  -> starting $svc (initial)..."
    dc up -d --no-deps --no-build "$svc"
    wait_service_healthy "$svc" 90
    return 0
  fi

  echo "  -> rolling $svc (zero-downtime scale 1->2)..."
  dc up -d --no-deps --no-build --scale "${svc}=2" --no-recreate "$svc"

  local all_ids new_id=""
  all_ids="$(dc ps -q "$svc" 2>/dev/null || true)"
  for cid in $all_ids; do
    case " $old_ids " in
      *" $cid "*) ;;
      *) new_id="$cid"; break ;;
    esac
  done

  if [ -z "$new_id" ]; then
    # Image digest was identical to running container; ensure desired state & health.
    wait_service_healthy "$svc" 60
    return 0
  fi

  if ! wait_container_healthy "$new_id" 90; then
    echo "  !! new $svc container ($new_id) failed healthcheck; removing failed container while keeping live instance"
    sudo docker rm -f "$new_id" >/dev/null 2>&1 || true
    return 1
  fi

  echo "  -> draining old $svc container(s): $old_ids"
  # shellcheck disable=SC2086
  sudo docker stop -t 20 $old_ids >/dev/null
  # shellcheck disable=SC2086
  sudo docker rm -f $old_ids >/dev/null
  dc up -d --no-deps --no-build --scale "${svc}=1" --no-recreate "$svc" >/dev/null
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
    sleep 3
  done
  echo "Containers not healthy in time:"
  dc ps
  return 1
}

smoke() {
  local base="http://127.0.0.1:${HTTP_PORT}"
  curl -sf "${base}/healthz"          > /dev/null || { echo "smoke: edge/nginx /healthz failed"; return 1; }
  curl -sf "${base}/api/health"       > /dev/null || { echo "smoke: public gateway /api/health failed"; return 1; }
  curl -sf "${base}/admin-api/health" > /dev/null || { echo "smoke: admin gateway /admin-api/health failed"; return 1; }
  curl -sf "${base}/"                 > /dev/null || { echo "smoke: student/faculty SPA shell failed"; return 1; }
  curl -sf "${base}/admin/"           > /dev/null || { echo "smoke: admin SPA shell /admin/ failed"; return 1; }
}

rollback() {
  trap - ERR
  set +e
  echo "!!! Deploy failed. Rolling back to '${PREV_TAG:-<none>}'"
  if [ "$MIGRATIONS_RAN" = "true" ]; then
    echo "NOTE: Database migrations already ran for $NEW_TAG. If rollback fails due to backward-incompatible schema changes, run ./scripts/restore.sh with the latest archive in ./backups/."
  fi
  if [ -n "$PREV_TAG" ] && [ "$PREV_TAG" != "$NEW_TAG" ]; then
    ACTIVE_TAG="$PREV_TAG"
    for svc in "${ROLLING_SERVICES[@]}"; do
      rollout_service "$svc" || dc up -d --no-deps --no-build "$svc" || true
    done
    dc up -d --no-deps --no-build caddy || true
    wait_healthy && echo "Rollback complete: running '$PREV_TAG'." || echo "Rollback did not reach healthy state. Manual action needed."
  else
    echo "No previous tag recorded; nothing to roll back to."
  fi
}

echo "=== 1/7 Pull images (tag: $NEW_TAG) ==="
if ! dc --profile migrate pull --quiet; then
  # Allow manual VM rollbacks (`ops.sh rollback <sha>`) to proceed if all target images are already cached locally
  ALL_CACHED="true"
  for img_svc in auth-service user-service quiz-service academic-service gateway admin-gateway nginx migrations; do
    if ! sudo docker image inspect "${IMAGE_PREFIX}-${img_svc}:${NEW_TAG}" >/dev/null 2>&1; then
      ALL_CACHED="false"
      break
    fi
  done
  if [ "$ALL_CACHED" = "true" ]; then
    echo "Registry pull skipped (expired CI token), using locally cached images for ${NEW_TAG}."
  else
    echo "ERROR: Failed to pull images for ${NEW_TAG} and images are not cached locally." >&2
    exit 1
  fi
fi

trap rollback ERR

echo "=== 2/7 Backup database ==="
if dc ps --status running --services | grep -q '^postgres$'; then
  ./scripts/backup.sh
else
  echo "Postgres not running yet (first deploy): skipping backup."
fi

echo "=== 3/7 Start database ==="
dc up -d --no-build postgres
wait_service_healthy postgres 90

echo "=== 4/7 Run migrations ==="
dc --profile migrate run --rm migrations
MIGRATIONS_RAN="true"

echo "=== 5/7 Zero-downtime rolling update ==="
for svc in "${ROLLING_SERVICES[@]}"; do
  rollout_service "$svc"
done

echo "=== 6/7 Ensure TLS edge (Caddy) & reload config ==="
if dc ps --status running --services | grep -q '^caddy$'; then
  dc up -d --no-deps --no-build caddy
  sudo docker exec xconnect-caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1 || true
else
  dc up -d --no-deps --no-build caddy
fi
wait_service_healthy caddy 60

echo "=== 7/7 Verify stack & install scheduled backup cron ==="
wait_healthy
smoke
./scripts/install-backup-cron.sh || echo "WARN: could not install /etc/cron.d/xconnect-backup (non-fatal)"

trap - ERR
# Record the tag that is now live so the next deploy can roll back to it.
grep -v '^TAG=' .env > .env.tmp || true
echo "TAG=$NEW_TAG" >> .env.tmp
mv .env.tmp .env
chmod 600 .env

echo "=== Housekeeping ==="
sudo docker image prune -f > /dev/null || true
sudo docker builder prune -af --filter "until=48h" > /dev/null || true
echo "=== DEPLOYED $NEW_TAG ZERO-DOWNTIME (previous: ${PREV_TAG:-none}) ==="
