#!/usr/bin/env bash
# ==============================================================================
# XConnect Platform Operations Script (Production VM)
# ==============================================================================

set -eo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_ROOT"

usage() {
  echo "Usage: $0 {status|health|logs|restart|clean|migrate}"
  echo ""
  echo "Commands:"
  echo "  status         Show detailed status of containers, health, memory and CPU"
  echo "  health         Run synthetic API health checks on all gateways and microservices"
  echo "  logs [svc]     Stream logs for all services or a specific service (e.g. gateway, auth-service)"
  echo "  restart [svc]  Restart all containers or a specific service gracefully"
  echo "  migrate        Run Prisma database migrations inside isolated container"
  echo "  clean          Prune dangling Docker images and build cache to free disk space"
  echo ""
  exit 1
}

COMMAND="${1:-status}"
TARGET="${2:-}"

case "$COMMAND" in
  status)
    echo "==================== DOCKER CONTAINERS ===================="
    sudo docker compose ps --format "table {{.Name}}\t{{.Status}}\t{{.Ports}}"
    echo ""
    echo "==================== CONTAINER RESOURCE USAGE ============="
    sudo docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}\t{{.NetIO}}"
    echo ""
    echo "==================== DISK SPACE ==========================="
    df -h / | awk 'NR==1 || NR==2'
    ;;

  health)
    echo "==================== SYNTHETIC HEALTH CHECKS =============="
    echo -n "Checking Public Gateway Health... "
    if curl -sf http://localhost/api/health > /dev/null; then
      echo "✅ OK"
    else
      echo "❌ UNHEALTHY"
    fi

    echo -n "Checking Admin Gateway Health...  "
    if curl -sf http://localhost/admin-api/health > /dev/null; then
      echo "✅ OK"
    else
      echo "❌ UNHEALTHY"
    fi

    echo -n "Checking PostgreSQL Service...    "
    if sudo docker exec xconnect-postgres pg_isready -U xconnect_user -d xconnect > /dev/null 2>&1; then
      echo "✅ OK"
    else
      echo "❌ UNHEALTHY"
    fi
    ;;

  logs)
    if [ -n "$TARGET" ]; then
      sudo docker compose logs -f --tail=100 "$TARGET"
    else
      sudo docker compose logs -f --tail=50
    fi
    ;;

  restart)
    if [ -n "$TARGET" ]; then
      echo "Gracefully restarting $TARGET..."
      sudo docker compose restart "$TARGET"
    else
      echo "Gracefully restarting all containers..."
      sudo docker compose restart
    fi
    ;;

  migrate)
    echo "Running database migrations..."
    sudo docker compose run --rm migrations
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
