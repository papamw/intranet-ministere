#!/usr/bin/env bash
# Test de restauration complet (ENF-04) sur une pile JETABLE : n'écrit jamais dans la pile de production.
#
#   deploy/scripts/test-restore.sh
#
# Déroulé : démarre une pile de test (projet Docker « intranet-restoretest »), y crée une direction et un fichier
# marqueurs, sauvegarde, SUPPRIME les marqueurs, restaure, puis vérifie que la base et les fichiers sont revenus.
# La pile de test est supprimée à la fin (volumes compris). Résultat : « RESTAURATION VÉRIFIÉE » et code 0, ou un échec.
# À rejouer chaque trimestre et avant la mise en production (docs/operations.md).
set -euo pipefail
cd "$(dirname "$0")/../.."

PROJECT=intranet-restoretest
WORK="$(mktemp -d)"
ENV_FILE="$WORK/test.env"
BACKUPS="$WORK/backups"
export COMPOSE_PROJECT_NAME="$PROJECT" ENV_FILE BACKUP_DIR="$BACKUPS" CONFIRM=oui

cat > "$ENV_FILE" <<ENV
POSTGRES_USER=intranet
POSTGRES_PASSWORD=restore-test-$(date +%s)
POSTGRES_DB=intranet
SESSION_SECRET=restore-test-session-secret-$(date +%s)-abcdef0123
COOKIE_SECURE=false
HTTP_PORT=${RESTORE_TEST_PORT:-18099}
ENV

compose() { docker compose -f deploy/docker-compose.yml --env-file "$ENV_FILE" "$@"; }
cleanup() {
  status=$?
  compose down -v >/dev/null 2>&1 || true
  echo "Pile de test supprimée. Sauvegardes de test conservées dans : $WORK (à supprimer à la main)."
  [ "$status" -eq 0 ] || echo "ÉCHEC du test de restauration (code $status)." >&2
}
trap cleanup EXIT

echo "== Démarrage de la pile de test"
compose up -d --build db migrate api
for _ in $(seq 1 60); do
  compose exec -T api wget -qO- http://127.0.0.1:3000/api/health >/dev/null 2>&1 && break
  sleep 3
done
compose exec -T api wget -qO- http://127.0.0.1:3000/api/health >/dev/null

echo "== Données marqueurs"
compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -qc "INSERT INTO departments (id, code, name, updated_at) VALUES (gen_random_uuid(), '"'"'RESTORE'"'"', '"'"'Direction marqueur'"'"', now());"'
compose exec -T api sh -c 'echo contenu-marqueur > /var/lib/intranet/files/marqueur.txt'

echo "== Sauvegarde"
deploy/scripts/backup.sh
SAVED="$(ls -1d "$BACKUPS"/intranet-* | tail -1)"

echo "== Suppression des marqueurs (simulation d'une perte)"
compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -qc "DELETE FROM departments WHERE code = '"'"'RESTORE'"'"';"'
compose exec -T api sh -c 'rm /var/lib/intranet/files/marqueur.txt'

echo "== Restauration"
deploy/scripts/restore.sh "$SAVED"

echo "== Vérification"
for _ in $(seq 1 40); do
  compose exec -T api wget -qO- http://127.0.0.1:3000/api/health >/dev/null 2>&1 && break
  sleep 3
done
dir="$(compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "SELECT name FROM departments WHERE code = '"'"'RESTORE'"'"';"' | tr -d '\r')"
file="$(compose exec -T api cat /var/lib/intranet/files/marqueur.txt | tr -d '\r')"
[ "$dir" = "Direction marqueur" ] || { echo "Base non restaurée (lu : « $dir »)" >&2; exit 1; }
[ "$file" = "contenu-marqueur" ] || { echo "Fichier non restauré (lu : « $file »)" >&2; exit 1; }
compose exec -T api wget -qO- http://127.0.0.1:3000/api/health >/dev/null || { echo "L'API ne répond pas après la restauration" >&2; exit 1; }

echo "RESTAURATION VÉRIFIÉE : base, fichiers et API sont revenus."
