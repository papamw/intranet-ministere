#!/usr/bin/env bash
# Parcours de bout en bout avec la vraie pile : Nginx, API, PostgreSQL (Docker), puis Playwright.
# Usage : npm run test:fullstack   (nécessite Docker ; la pile est créée puis supprimée)
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT=intranet-fullstack
PORT="${FULLSTACK_PORT:-18080}"
ENV_FILE="$(mktemp)"
cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then
    echo "--- Échec (code $status) : journaux des conteneurs ---"
    docker compose -f deploy/docker-compose.yml --env-file "$ENV_FILE" -p "$PROJECT" logs --no-color --tail 60 migrate api db 2>&1 || true
  fi
  docker compose -f deploy/docker-compose.yml --env-file "$ENV_FILE" -p "$PROJECT" down -v >/dev/null 2>&1 || true
  rm -f "$ENV_FILE"
}
trap cleanup EXIT

cat > "$ENV_FILE" <<ENV
POSTGRES_USER=intranet
POSTGRES_PASSWORD=fullstack-test-only
POSTGRES_DB=intranet
SESSION_SECRET=fullstack-test-session-secret-0123456789
COOKIE_SECURE=false
HTTP_PORT=$PORT
ENV

compose() { docker compose -f deploy/docker-compose.yml --env-file "$ENV_FILE" -p "$PROJECT" "$@"; }

compose up -d --build
echo "Attente de l'API…"
for _ in $(seq 1 60); do
  if curl -fs "http://localhost:$PORT/api/health" >/dev/null 2>&1; then break; fi
  sleep 2
done
curl -fs "http://localhost:$PORT/api/health" >/dev/null

export FULLSTACK_PROVISIONAL_PASSWORD="Provisoire-test-2026"
export FULLSTACK_ID="A-001"
compose run --rm -e ADMIN_PASSWORD="$FULLSTACK_PROVISIONAL_PASSWORD" migrate \
  npx tsx scripts/create-admin.ts "$FULLSTACK_ID" admin@example.test Awa DIOP DSSI

export FULLSTACK_URL="http://localhost:$PORT"
npm exec -w @intranet/web -- playwright test -c playwright.fullstack.config.ts
