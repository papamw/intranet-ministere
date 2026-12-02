#!/usr/bin/env bash
# Restauration complète depuis un dossier de sauvegarde (ENF-04). DESTRUCTIF : remplace la base et les fichiers.
#   deploy/scripts/restore.sh backups/intranet-20261111-020000
# À tester avant la mise en production, puis chaque trimestre (docs/operations.md).
set -euo pipefail

SRC="${1:?Usage : restore.sh <dossier de sauvegarde>}"
COMPOSE=(docker compose -f deploy/docker-compose.yml --env-file "${ENV_FILE:-.env}")

(cd "$SRC" && sha256sum -c SHA256SUMS)

if [ "${CONFIRM:-}" != "oui" ]; then
  echo "Cette opération remplace la base et les fichiers actuels par $SRC."
  read -r -p "Tapez « oui » pour continuer : " answer
  [ "$answer" = "oui" ] || { echo "Annulé."; exit 1; }
fi

echo "Arrêt de l'API…"
"${COMPOSE[@]}" stop api web

echo "Restauration de la base…"
"${COMPOSE[@]}" exec -T db sh -c 'dropdb -U "$POSTGRES_USER" --if-exists "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'
"${COMPOSE[@]}" exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --exit-on-error' < "$SRC/db.dump"

echo "Restauration des fichiers…"
"${COMPOSE[@]}" run --rm --no-deps -T --entrypoint sh api -c 'rm -rf /var/lib/intranet/files/* && tar -C /var/lib/intranet -xzf -' < "$SRC/files.tar.gz"

echo "Redémarrage…"
"${COMPOSE[@]}" up -d api web
echo "Restauration terminée. Vérifiez : curl -fsS http://localhost:\${HTTP_PORT:-8080}/api/health"
