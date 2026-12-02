#!/usr/bin/env bash
# Contrôle avant la mise en service : vérifie la configuration du serveur et signale ce qui manque.
# Ne modifie rien. À lancer depuis la racine du dépôt, sur le serveur :
#   deploy/scripts/preflight.sh https://intranet.ministere.example      (adresse publique de l'intranet)
# Code de sortie : 0 si aucun point bloquant (les avertissements restent possibles), 1 sinon.
set -uo pipefail
cd "$(dirname "$0")/../.."

BASE="${1:-}"
ENV_FILE="${ENV_FILE:-.env}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
FAIL=0
WARN=0
ok() { printf '  [OK]       %s\n' "$1"; }
warn() { printf '  [ATTENTION] %s\n' "$1"; WARN=$((WARN + 1)); }
fail() { printf '  [BLOQUANT] %s\n' "$1"; FAIL=$((FAIL + 1)); }
envval() { grep -E "^$1=" "$ENV_FILE" 2>/dev/null | head -1 | cut -d= -f2-; }

echo "== Configuration ($ENV_FILE)"
if [ ! -f "$ENV_FILE" ]; then
  fail "fichier $ENV_FILE absent (deploy/scripts/install.sh le crée)"
else
  mode="$(stat -c %a "$ENV_FILE" 2>/dev/null || stat -f %Lp "$ENV_FILE" 2>/dev/null || echo ?)"
  case "$mode" in 600 | 400) ok "droits de $ENV_FILE : $mode" ;; *) warn "droits de $ENV_FILE : $mode (attendu 600 : chmod 600 $ENV_FILE)" ;; esac
  secret="$(envval SESSION_SECRET)"
  if [ "${#secret}" -lt 32 ]; then fail "SESSION_SECRET : 32 caractères au moins"
  elif echo "$secret" | grep -qiE 'change-me|dev-only|example|test'; then fail "SESSION_SECRET ressemble à une valeur d'exemple"
  else ok "SESSION_SECRET : longueur et valeur correctes"; fi
  if envval POSTGRES_PASSWORD | grep -qiE 'change-me|^dev$|password|test|^$'; then fail "POSTGRES_PASSWORD est une valeur d'exemple ou vide"; else ok "POSTGRES_PASSWORD : défini"; fi
  [ "$(envval COOKIE_SECURE)" = "false" ] && fail "COOKIE_SECURE=false : le cookie de session doit être « Secure » en production" || ok "COOKIE_SECURE actif"
  [ "$(envval RATE_LIMIT_FACTOR)" ] && [ "$(envval RATE_LIMIT_FACTOR)" != "1" ] && fail "RATE_LIMIT_FACTOR=$(envval RATE_LIMIT_FACTOR) : à réserver aux tests de charge"
fi
git check-ignore -q "$ENV_FILE" 2>/dev/null && ok "$ENV_FILE est ignoré par git" || warn "$ENV_FILE n'est pas ignoré par git (ou dépôt absent)"

echo "== Services Docker"
if docker compose -f deploy/docker-compose.yml --env-file "$ENV_FILE" ps --format '{{.Service}} {{.State}} {{.Health}}' >/tmp/preflight.ps 2>/dev/null; then
  for svc in db api web clamd; do
    line="$(grep -E "^$svc " /tmp/preflight.ps || true)"
    case "$line" in
      "$svc running healthy" | "$svc running ") ok "$svc : en marche" ;;
      "") fail "$svc : absent (docker compose up -d)" ;;
      *) fail "$svc : $line" ;;
    esac
  done
  rm -f /tmp/preflight.ps
else
  fail "docker compose indisponible ou pile non créée"
fi

echo "== Accès et HTTPS"
if [ -z "$BASE" ]; then
  warn "adresse publique non donnée : tests d'accès ignorés (deploy/scripts/preflight.sh https://…)"
else
  case "$BASE" in https://*) ok "adresse en HTTPS" ;; *) fail "l'adresse n'est pas en HTTPS : $BASE" ;; esac
  if curl -fsS -m 10 "$BASE/api/health" >/dev/null 2>&1; then ok "GET /api/health répond"; else fail "GET /api/health ne répond pas (certificat invalide ou serveur arrêté ?)"; fi
  headers="$(curl -sS -m 10 -D - -o /dev/null "$BASE/" 2>/dev/null || true)"
  for h in strict-transport-security content-security-policy x-frame-options x-content-type-options; do
    echo "$headers" | grep -qi "^$h:" && ok "en-tête $h présent" || fail "en-tête $h absent"
  done
  [ "$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$BASE/api/admin/modules" 2>/dev/null)" = "401" ] && ok "routes d'administration refusées sans connexion (401)" || fail "GET /api/admin/modules ne répond pas 401 sans connexion"
fi

echo "== Antivirus (EF-34)"
db_age_days=$(docker compose -f deploy/docker-compose.yml --env-file "$ENV_FILE" exec -T clamd sh -c 'now=$(date +%s); newest=0; for f in /var/lib/clamav/*.c?d; do m=$(stat -c %Y "$f"); [ "$m" -gt "$newest" ] && newest=$m; done; echo $(( (now - newest) / 86400 ))' 2>/dev/null || echo "")
if [ -z "$db_age_days" ]; then fail "signatures ClamAV illisibles"
elif [ "$db_age_days" -le 7 ]; then ok "signatures ClamAV : ${db_age_days} jour(s)"
else warn "signatures ClamAV vieilles de ${db_age_days} jours (deploy/scripts/clamav-import.sh, à répéter chaque semaine)"; fi

echo "== Sauvegarde (ENF-04)"
latest="$(ls -1d "$BACKUP_DIR"/intranet-* 2>/dev/null | tail -1)"
if [ -z "$latest" ]; then
  fail "aucune sauvegarde dans $BACKUP_DIR (deploy/scripts/backup.sh)"
else
  age_h=$(( ($(date +%s) - $(stat -c %Y "$latest" 2>/dev/null || stat -f %m "$latest")) / 3600 ))
  [ "$age_h" -le 26 ] && ok "dernière sauvegarde : il y a ${age_h} h" || warn "dernière sauvegarde : il y a ${age_h} h (une par jour attendue)"
  (cd "$latest" && sha256sum -c SHA256SUMS >/dev/null 2>&1) && ok "sommes de contrôle de la dernière sauvegarde valides" || fail "sommes de contrôle invalides : $latest"
fi
crontab -l 2>/dev/null | grep -q 'backup.sh' && ok "sauvegarde planifiée (cron)" || warn "aucune tâche cron « backup.sh » pour cet utilisateur"
[ -n "${BACKUP_COPY:-}" ] && ok "second support : $BACKUP_COPY" || warn "BACKUP_COPY non défini : pas de copie sur un second support"

echo "== Disque"
used="$(df -P . | awk 'NR==2 {gsub("%","",$5); print $5}')"
[ "${used:-100}" -lt 80 ] && ok "espace disque utilisé : ${used} %" || warn "espace disque utilisé : ${used} % (au-delà de 80 %)"

echo
echo "Bloquants : $FAIL — Avertissements : $WARN"
[ "$FAIL" -eq 0 ] && echo "Aucun point bloquant." || echo "Corriger les points bloquants avant la mise en service."
[ "$FAIL" -eq 0 ]
