#!/usr/bin/env bash
# Sauvegarde quotidienne de la base et des fichiers déposés (ENF-04).
#   BACKUP_DIR   dossier des sauvegardes (défaut : ./backups)
#   BACKUP_COPY  second support : dossier monté (NFS, disque externe) où copier le résultat (facultatif)
#   KEEP_DAYS    durée de conservation (défaut : 30)
# Lancer depuis la racine du dépôt, avec le même fichier .env que le déploiement :
#   0 2 * * *  cd /opt/intranet && deploy/scripts/backup.sh >> backups/backup.log 2>&1
set -euo pipefail

COMPOSE=(docker compose -f deploy/docker-compose.yml --env-file "${ENV_FILE:-.env}")
BACKUP_DIR="${BACKUP_DIR:-./backups}"
KEEP_DAYS="${KEEP_DAYS:-30}"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="$BACKUP_DIR/intranet-$STAMP"

mkdir -p "$OUT"
umask 077

echo "[$(date +%Y-%m-%dT%H:%M:%S)] Sauvegarde de la base…"
"${COMPOSE[@]}" exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' > "$OUT/db.dump"

echo "[$(date +%Y-%m-%dT%H:%M:%S)] Sauvegarde des fichiers déposés…"
"${COMPOSE[@]}" exec -T api tar -C /var/lib/intranet -czf - files > "$OUT/files.tar.gz"

# Somme de contrôle : vérifiée avant toute restauration.
(cd "$OUT" && sha256sum db.dump files.tar.gz > SHA256SUMS)
# Un dump vide ou tronqué ne doit jamais passer pour une sauvegarde valide.
[ -s "$OUT/db.dump" ] && [ -s "$OUT/files.tar.gz" ] || { echo "Sauvegarde vide : abandon" >&2; exit 1; }

if [ -n "${BACKUP_COPY:-}" ]; then
  echo "[$(date +%Y-%m-%dT%H:%M:%S)] Copie sur le second support : $BACKUP_COPY"
  mkdir -p "$BACKUP_COPY"
  cp -R "$OUT" "$BACKUP_COPY/"
fi

echo "[$(date +%Y-%m-%dT%H:%M:%S)] Suppression des sauvegardes de plus de $KEEP_DAYS jours"
find "$BACKUP_DIR" -maxdepth 1 -type d -name 'intranet-*' -mtime "+$KEEP_DAYS" -exec rm -rf {} +
[ -z "${BACKUP_COPY:-}" ] || find "$BACKUP_COPY" -maxdepth 1 -type d -name 'intranet-*' -mtime "+$KEEP_DAYS" -exec rm -rf {} +

echo "[$(date +%Y-%m-%dT%H:%M:%S)] Terminé : $OUT"
