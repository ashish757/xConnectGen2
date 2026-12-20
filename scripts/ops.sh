#!/usr/bin/env bash
# ==============================================================================
# XConnect Platform Operations Script (Production VM)
# ==============================================================================

set -eo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_ROOT"

if [ -f .env ]; then
  # shellcheck disable=SC1091
  set -a; . ./.env; set +a
fi

DB_USER="${DB_USER:-xconnect_user}"
DB_NAME="${DB_NAME:-xconnect}"
HTTP_PORT="${HTTP_PORT:-80}"

if [ -n "${DB_PASSWORD:-}" ] && command -v python3 >/dev/null 2>&1; then
  DB_PASSWORD_ENC="$(python3 -c 'import os, urllib.parse; print(urllib.parse.quote(os.environ["DB_PASSWORD"], safe=""))')"
else
  DB_PASSWORD_ENC="${DB_PASSWORD:-}"
fi

dc() {
  sudo env DB_PASSWORD_ENC="$DB_PASSWORD_ENC" docker compose "$@"
}

usage() {
  echo "Usage: $0 {status|health|logs|restart|migrate|backup|rollback|validate|clean}"
  echo ""
  echo "Commands:"
  echo "  status           Show detailed status of containers, health, memory and CPU"
  echo "  health           Run synthetic health checks on edge, gateways, SPAs, and Postgres"
  echo "  logs [svc]       Stream logs for all services or a specific service (e.g. gateway, caddy)"
  echo "  restart [svc]    Restart all containers or a specific service gracefully"
  echo "  migrate          Run Prisma database migrations inside isolated container"
  echo "  backup           Create a verified logical database backup (+ offsite upload if configured)"
  echo "  rollback <tag>   Zero-downtime roll back to a previously published image tag (git SHA)"
  echo "  validate         Validate .env and .env.docker configuration and secrets"
  echo "  clean            Prune dangling Docker images and build cache to free disk space"
  echo ""
  exit 1
}

COMMAND="${1:-status}"
TARGET="${2:-}"

case "$COMMAND" in
  status)
    echo "==================== DOCKER CONTAINERS ===================="
    dc ps --format "table {{.Name}}\t{{.Service}}\t{{.Status}}\t{{.Ports}}"
    echo ""
    echo "==================== CONTAINER RESOURCE USAGE ============="
    sudo docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}\t{{.NetIO}}"
    echo ""
    echo "==================== DISK SPACE ==========================="
    df -h / | awk 'NR==1 || NR==2'
    ;;

  health)
    BASE_URL="http://127.0.0.1:${HTTP_PORT}"
    echo "==================== SYNTHETIC HEALTH CHECKS =============="
    echo -n "Checking Edge / Nginx Liveness...  "
    if curl -sf "${BASE_URL}/healthz" > /dev/null; then
      echo "OK"
    else
      echo "UNHEALTHY"
    fi

    echo -n "Checking Public Gateway Health...  "
    if curl -sf "${BASE_URL}/api/health" > /dev/null; then
      echo "OK"
    else
      echo "UNHEALTHY"
    fi

    echo -n "Checking Admin Gateway Health...   "
    if curl -sf "${BASE_URL}/admin-api/health" > /dev/null; then
      echo "OK"
    else
      echo "UNHEALTHY"
    fi

    echo -n "Checking Student/Faculty SPA...    "
    if curl -sf "${BASE_URL}/" > /dev/null; then
      echo "OK"
    else
      echo "UNHEALTHY"
    fi

    echo -n "Checking Admin Portal SPA...       "
    if curl -sf "${BASE_URL}/admin/" > /dev/null; then
      echo "OK"
    else
      echo "UNHEALTHY"
    fi

    echo -n "Checking PostgreSQL Service...     "
    if dc exec -T postgres pg_isready -U "$DB_USER" -d "$DB_NAME" > /dev/null 2>&1; then
      echo "OK"
    else
      echo "UNHEALTHY"
    fi
    ;;

  logs)
    if [ -n "$TARGET" ]; then
      dc logs -f --tail=100 "$TARGET"
    else
      dc logs -f --tail=50
    fi
    ;;

  restart)
    if [ -n "$TARGET" ]; then
      echo "Gracefully restarting $TARGET..."
      dc restart "$TARGET"
    else
      echo "Gracefully restarting all containers..."
      dc restart
    fi
    ;;

  migrate)
    echo "Running database migrations..."
    dc --profile migrate run --rm migrations
    ;;

  backup)
    export DC="sudo env DB_PASSWORD_ENC=$DB_PASSWORD_ENC docker compose"
    ./scripts/backup.sh
    ;;

  rollback)
    if [ -z "$TARGET" ]; then
      echo "ERROR: specify a tag to roll back to (e.g. $0 rollback <git-sha>)" >&2
      exit 1
    fi
    ./scripts/deploy.sh "$TARGET"
    ;;

  validate)
    ./scripts/validate-env.sh
    ;;

  clean)
    echo "Pruning dangling images and build cache..."
    sudo docker builder prune -af --filter "until=24h"
    sudo docker image prune -f
    df -h / | awk 'NR==1 || NR==2'
    ;;

  *)
    usage
    ;;
esac
