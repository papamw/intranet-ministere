#!/usr/bin/env bash
# Installation sur un serveur vierge, à partir d'un clone du dépôt (ENF-10).
#
#   git clone <url-du-depot> intranet && cd intranet
#   deploy/scripts/install.sh --admin <matricule> <courriel> <prénom> <nom> [code-direction]
#
# Le script : vérifie Docker, crée .env avec des secrets aléatoires (s'il n'existe pas), construit et démarre la pile,
# attend que l'API réponde, puis crée le premier administrateur (si --admin est donné).
# Il est relançable sans danger : un .env existant n'est jamais écrasé.
#
# Options :
#   --http           cookie de session non « Secure » : seulement pour un essai sans TLS (déconseillé en production)
#   --port <n>       port HTTP exposé par Nginx (8080 par défaut)
#   --admin ...      crée le premier administrateur (le mot de passe provisoire est affiché une seule fois)
set -euo pipefail
cd "$(dirname "$0")/../.."

HTTP_ONLY=false
PORT=""
ADMIN_ARGS=()
while [ $# -gt 0 ]; do
  case "$1" in
    --http) HTTP_ONLY=true; shift ;;
    --port) PORT="${2:?--port demande un numéro}"; shift 2 ;;
    --admin) shift; ADMIN_ARGS=("$@"); break ;;
    -h | --help) sed -n 2,16p "$0"; exit 0 ;;
    *) echo "Option inconnue : $1 (voir --help)" >&2; exit 2 ;;
  esac
done
if [ "${#ADMIN_ARGS[@]}" -gt 0 ] && [ "${#ADMIN_ARGS[@]}" -lt 4 ]; then
  echo "--admin demande : <matricule> <courriel> <prénom> <nom> [code-direction]" >&2
  exit 2
fi

command -v docker >/dev/null 2>&1 || { echo "Docker est requis (24 ou plus, avec le plugin Compose)." >&2; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "Le plugin « docker compose » est requis." >&2; exit 1; }
docker info >/dev/null 2>&1 || { echo "Le démon Docker ne répond pas (droits ou service arrêté)." >&2; exit 1; }

random() { # $1 = nombre d'octets aléatoires, sortie en base64 sans caractères gênants
  if command -v openssl >/dev/null 2>&1; then openssl rand -base64 "$1" | tr -d '\n=+/'
  else head -c "$1" /dev/urandom | base64 | tr -d '\n=+/'; fi
}

if [ -f .env ]; then
  echo "== .env existant conservé"
else
  echo "== Création de .env (secrets aléatoires)"
  umask 077
  cat > .env <<ENV
POSTGRES_USER=intranet
POSTGRES_PASSWORD=$(random 24)
POSTGRES_DB=intranet
SESSION_SECRET=$(random 48)
COOKIE_SECURE=$([ "$HTTP_ONLY" = true ] && echo false || echo true)
HTTP_PORT=${PORT:-8080}
ENV
  if [ "$HTTP_ONLY" = true ]; then
    echo "   Attention : COOKIE_SECURE=false. Placer un TLS devant Nginx avant la production."
  fi
fi

compose() { docker compose -f deploy/docker-compose.yml --env-file .env "$@"; }

echo "== Construction et démarrage (la première fois : téléchargement des images, quelques minutes)"
compose up -d --build

HTTP_PORT_EFFECTIVE="$(grep -E '^HTTP_PORT=' .env | cut -d= -f2)"
HTTP_PORT_EFFECTIVE="${HTTP_PORT_EFFECTIVE:-8080}"
echo "== Attente de l'API sur le port ${HTTP_PORT_EFFECTIVE}"
ok=false
for _ in $(seq 1 90); do
  if curl -fs "http://localhost:${HTTP_PORT_EFFECTIVE}/api/health" >/dev/null 2>&1; then ok=true; break; fi
  sleep 2
done
if [ "$ok" != true ]; then
  echo "L'API ne répond pas. Journaux :" >&2
  compose logs --no-color --tail 40 migrate api db >&2 || true
  exit 1
fi

if [ "${#ADMIN_ARGS[@]}" -gt 0 ]; then
  echo "== Création du premier administrateur"
  compose run --rm migrate npx tsx scripts/create-admin.ts "${ADMIN_ARGS[@]}"
else
  echo "== Aucun administrateur créé. Pour en créer un :"
  echo "   docker compose -f deploy/docker-compose.yml --env-file .env run --rm migrate \\"
  echo "     npx tsx scripts/create-admin.ts <matricule> <courriel> <prénom> <nom> [code-direction]"
fi

echo
echo "Intranet prêt : http://<adresse-du-serveur>:${HTTP_PORT_EFFECTIVE}  (santé : /api/health)"
