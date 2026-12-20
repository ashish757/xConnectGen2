#!/usr/bin/env bash
# Pre-flight validation of .env and .env.docker before running migrations or replacing containers.
# Catches missing files, unreplaced placeholder secrets, invalid 32-byte base64 keys, and HTTP/TLS mismatches.
set -euo pipefail

cd "$(dirname "$0")/.."

ERRORS=0
fail() {
  echo "ERROR [validate-env]: $*" >&2
  ERRORS=$((ERRORS + 1))
}
warn() {
  echo "WARN  [validate-env]: $*" >&2
}

if [ ! -f .env ]; then
  fail ".env file is missing (requires at least DB_PASSWORD and IMAGE_PREFIX)"
fi

if [ ! -f .env.docker ]; then
  fail ".env.docker file is missing (copy .env.docker.example to .env.docker and populate production secrets)"
fi

if [ "$ERRORS" -gt 0 ]; then
  exit 1
fi

# Read values safely in subshells so caller environment isn't polluted
check_env() {
  # shellcheck disable=SC1091
  set -a
  . ./.env
  . ./.env.docker
  set +a

  [ -n "${DB_PASSWORD:-}" ] || fail "DB_PASSWORD is empty in .env"

  for key in JWT_PUBLIC_KEY JWT_PRIVATE_KEY OTP_HMAC_SECRET IMPORT_SECRET_KEY; do
    val="${!key:-}"
    if [ -z "$val" ]; then
      fail "$key is missing or empty in .env.docker"
    elif echo "$val" | grep -qi "REPLACE_WITH"; then
      fail "$key in .env.docker still contains example placeholder value"
    fi
  done

  # Verify IMPORT_SECRET_KEY decodes to exactly 32 bytes (required by ImportCryptoService in production)
  if [ -n "${IMPORT_SECRET_KEY:-}" ] && ! echo "${IMPORT_SECRET_KEY}" | grep -qi "REPLACE_WITH"; then
    if command -v python3 >/dev/null 2>&1; then
      KEY_LEN="$(IMPORT_SECRET_KEY="$IMPORT_SECRET_KEY" python3 -c 'import os, base64
try:
    s = os.environ["IMPORT_SECRET_KEY"].strip().replace("-", "+").replace("_", "/")
    s += "=" * (-len(s) % 4)
    print(len(base64.b64decode(s)))
except Exception:
    print(-1)')"
      if [ "$KEY_LEN" != "32" ]; then
        fail "IMPORT_SECRET_KEY must be base64-encoded and decode to exactly 32 bytes (got ${KEY_LEN})"
      fi
    fi
  fi

  # ConsoleMailProvider throws in NODE_ENV=production; warn loudly if still set to console
  if [ "${MAIL_PROVIDER:-console}" = "console" ]; then
    warn "MAIL_PROVIDER is 'console' in .env.docker; password-reset OTP emails will fail in NODE_ENV=production until MAIL_PROVIDER=smtp is configured."
  fi

  # Check HTTPS domain vs COOKIE_SECURE alignment
  SITE_ADDR="${SITE_ADDRESS:-http://:8080}"
  if ! echo "$SITE_ADDR" | grep -qE '^http://|^:'; then
    if [ "${COOKIE_SECURE:-false}" != "true" ]; then
      warn "SITE_ADDRESS='${SITE_ADDR}' uses HTTPS, but COOKIE_SECURE is not 'true' in .env.docker. Set COOKIE_SECURE=true so refresh cookies are TLS-only."
    fi
    if echo "${CORS_ORIGINS:-}" | grep -q 'localhost'; then
      warn "SITE_ADDRESS='${SITE_ADDR}' is a domain, but CORS_ORIGINS in .env.docker still references localhost."
    fi
  fi

  if [ -z "${BACKUP_AZURE_SAS_URL:-}" ] && [ -z "${BACKUP_S3_URI:-}" ]; then
    warn "Neither BACKUP_AZURE_SAS_URL nor BACKUP_S3_URI is set in .env; backups will only be stored on the local VM disk (./backups)."
  fi

  return "$ERRORS"
}

check_env
echo "Environment validation passed."
