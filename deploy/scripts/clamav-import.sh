#!/usr/bin/env bash
# Importe les signatures ClamAV sur un serveur sans accès à Internet (ENF-05, EF-34).
#
# 1. Sur un poste connecté, télécharger les signatures dans un dossier :
#      mkdir clamav-db && docker run --rm -v "$PWD/clamav-db:/var/lib/clamav" --entrypoint freshclam clamav/clamav:1.4
#    (ou : pip install cvdupdate && cvd config set --dbdir "$PWD/clamav-db" && cvd update)
# 2. Copier le dossier sur le serveur (clé USB, partage interne), puis, depuis la racine du dépôt :
#      deploy/scripts/clamav-import.sh /chemin/vers/clamav-db
# 3. Dans .env : CLAMAV_NO_FRESHCLAMD=true (évite les tentatives de mise à jour en ligne).
#
# À répéter chaque semaine au moins : des signatures périmées laissent passer les menaces récentes (voir
# docs/mise-en-service.md). Le script écrit dans le volume de l'antivirus, qu'il tourne ou non, puis recharge les
# signatures s'il tourne. Il ne supprime rien.
set -euo pipefail
cd "$(dirname "$0")/../.."

SRC="${1:?Usage : clamav-import.sh <dossier contenant main, daily et bytecode (.cvd ou .cld)>}"
[ -d "$SRC" ] || { echo "Dossier introuvable : $SRC" >&2; exit 1; }
SRC="$(cd "$SRC" && pwd)"
for db in main daily bytecode; do
  if [ ! -f "$SRC/$db.cvd" ] && [ ! -f "$SRC/$db.cld" ]; then
    echo "Signature manquante dans $SRC : $db.cvd (ou $db.cld)" >&2
    exit 1
  fi
done

COMPOSE=(docker compose -f deploy/docker-compose.yml --env-file "${ENV_FILE:-.env}")

echo "Copie des signatures dans le volume de l'antivirus…"
"${COMPOSE[@]}" run --rm --no-deps -T -u root -v "$SRC":/import:ro --entrypoint sh clamd -c '
  set -e
  for db in main daily bytecode; do
    for f in /import/$db.cvd /import/$db.cld; do
      [ -f "$f" ] && cp "$f" /var/lib/clamav/
    done
  done
  chown clamav:clamav /var/lib/clamav/*.c?d
  ls -l /var/lib/clamav/*.c?d'

echo "Démarrage ou rechargement de l'antivirus…"
"${COMPOSE[@]}" up -d clamd
for _ in $(seq 1 60); do
  if "${COMPOSE[@]}" exec -T clamd clamdcheck.sh >/dev/null 2>&1; then
    "${COMPOSE[@]}" exec -T clamd clamdscan --reload >/dev/null 2>&1 || true
    echo "Antivirus prêt, signatures importées."
    exit 0
  fi
  sleep 3
done
echo "L'antivirus ne répond pas après l'import : docker compose logs clamd" >&2
exit 1
