#!/bin/sh
# Applies Prisma migrations for every service schema, in a fixed order, and fails fast.
# Prisma itself takes a Postgres advisory lock, so two concurrent runs cannot collide.
#
# Required env: DB_HOST DB_USER DB_PASSWORD DB_NAME   (DB_PORT optional, default 5432)
# Optional env: MIGRATE_TIMEOUT_SECONDS (default 300)
set -eu

: "${DB_HOST:?DB_HOST is required}"
: "${DB_USER:?DB_USER is required}"
: "${DB_PASSWORD:?DB_PASSWORD is required}"
: "${DB_NAME:?DB_NAME is required}"
DB_PORT="${DB_PORT:-5432}"
TIMEOUT="${MIGRATE_TIMEOUT_SECONDS:-300}"

# Percent-encode the password so special characters (! @ : /) cannot break the URL.
ENC_PASSWORD="$(node -e 'process.stdout.write(encodeURIComponent(process.env.DB_PASSWORD))')"

# directory -> postgres schema
SERVICES="auth:auth user:users quiz:quiz academic:academic"

for entry in $SERVICES; do
  dir="${entry%%:*}"
  schema="${entry##*:}"
  export DATABASE_URL="postgresql://${DB_USER}:${ENC_PASSWORD}@${DB_HOST}:${DB_PORT}/${DB_NAME}?schema=${schema}"

  echo "=== [${dir}] applying migrations to schema '${schema}' ==="
  cd "/migrate/${dir}"
  timeout "${TIMEOUT}" /migrate/node_modules/.bin/prisma migrate deploy

  echo "=== [${dir}] verifying ==="
  /migrate/node_modules/.bin/prisma migrate status
done

echo "=== ALL MIGRATIONS APPLIED AND VERIFIED ==="
