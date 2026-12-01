# Déploiement

Guide d'installation, de sauvegarde et de mise à jour (ENF-10). Exploitation détaillée : `docs/operations.md` ; sécurité : `docs/security.md` ; recette : `docs/recette.md`.

## Prérequis

- Linux (ou macOS pour le développement), Docker 24+ avec le plugin Compose.
- Node.js 22 LTS seulement pour travailler hors Docker (`.nvmrc`).

## Développement

```bash
docker compose -f deploy/docker-compose.dev.yml up
```

- Interface : <http://localhost:5173> (rechargement automatique)
- API : <http://localhost:3000/api/health>
- Les sources de `apps/api`, `apps/web` et `packages` sont montées dans les conteneurs.
- Mot de passe de la base : valeur de développement par défaut, jamais utilisée en production.

## Installation sur un serveur vierge, depuis le dépôt GitHub

Seuls Git et Docker (24+, plugin Compose) sont requis sur le serveur. Le dépôt est privé : sur le serveur, s'authentifier
auprès de GitHub (clé de déploiement en lecture seule ou jeton d'accès) avant le clone.

```bash
git clone <url-du-depot> intranet && cd intranet
git checkout <branche-ou-étiquette>          # la version à installer
deploy/scripts/install.sh --admin <matricule> <courriel> <prénom> <nom> [code-direction]
```

Le script crée `.env` avec des secrets aléatoires, construit et démarre la pile, attend l'API et crée le premier
administrateur (mot de passe provisoire affiché une seule fois). `--http` désactive le cookie `Secure` pour un essai sans
TLS ; `--port <n>` change le port exposé. Il est relançable : un `.env` existant n'est jamais écrasé. La première
construction télécharge les images et les dépendances (accès Internet requis **à l'installation seulement** ; l'application,
elle, n'appelle aucune ressource externe). Les étapes détaillées ci-dessous font la même chose à la main.

## Installation manuelle (préproduction, production)

```bash
cp .env.example .env        # puis remplacer POSTGRES_PASSWORD et SESSION_SECRET (openssl rand -base64 48) ; l'API refuse de démarrer avec la valeur d'exemple
docker compose -f deploy/docker-compose.yml --env-file .env up -d --build
```

Les migrations et les données de référence sont appliquées automatiquement (service `migrate`).
Le cookie de session est `Secure` : il exige HTTPS. Pour un essai en HTTP seulement avant la mise en place de TLS
(phase 6), mettre `COOKIE_SECURE=false` dans `.env`.

### Premier administrateur

```bash
docker compose -f deploy/docker-compose.yml --env-file .env run --rm migrate \
  npx tsx scripts/create-admin.ts <matricule> <courriel> <prénom> <nom> [code-direction]
```

Le mot de passe provisoire est affiché une seule fois (ou fourni par `ADMIN_PASSWORD`) ; l'administrateur doit le
changer à sa première connexion. Détails : `docs/auth.md`.

### Accès

- Interface : `http://<serveur>:8080` (port réglable par `HTTP_PORT`).
- Seul Nginx est exposé. La base et l'API ne sont joignables que sur le réseau interne de Docker.
- Les conteneurs applicatifs et Nginx ne tournent pas en root.
- Contrôle de santé : `GET /api/health`.

## Sauvegarde et restauration (ENF-04)

```bash
deploy/scripts/backup.sh                                   # base + fichiers dans ./backups, 30 jours
BACKUP_COPY=/mnt/secours deploy/scripts/backup.sh          # avec copie sur un second support
deploy/scripts/restore.sh backups/intranet-AAAAMMJJ-HHMMSS # restauration complète (destructif, demande confirmation)
```

Planification quotidienne et test de restauration trimestriel : `docs/operations.md`.

## Mise à jour

1. Sauvegarde obligatoire : `deploy/scripts/backup.sh`.
2. `git pull` (ou dépôt de la nouvelle version), puis
   `docker compose -f deploy/docker-compose.yml --env-file .env up -d --build`.
3. Les migrations s'appliquent seules (service `migrate`). Vérifier `GET /api/health`.
4. En cas d'échec : restaurer la sauvegarde de l'étape 1 et revenir à la version précédente du code.

## Ajouter ou retirer un module

`npm run new:module -- <identifiant>` génère le dossier du module (API et interface) ; un module s'active ou se
désactive dans Administration > Modules, sans redémarrage. Règles : `docs/modules.md`.

## TLS et nom de domaine

HTTPS est fourni par un complément du compose, avec le certificat du ministère (`deploy/certs/fullchain.pem` et
`privkey.pem`, jamais versionnés) :

```bash
docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.tls.yml --env-file .env up -d
```

Le port 80 renvoie vers HTTPS ; HSTS est envoyé ; le cookie de session reste « Secure ». Vérifié avec un certificat
auto-signé (connexion, cookie, redirection, en-têtes). **À fournir par la DSSI** : domaine et certificat.
Procédure complète : `docs/mise-en-service.md`.

## Antivirus hors ligne

Sans accès à Internet : `CLAMAV_NO_FRESHCLAMD=true` dans `.env`, puis `deploy/scripts/clamav-import.sh <dossier>`
chaque semaine (signatures téléchargées sur un poste connecté). Vérifié : import dans un volume vide, démarrage sans
connexion, détection du fichier de test EICAR.

## Contrôle avant la mise en service

```bash
deploy/scripts/preflight.sh https://intranet.infra.gouv.sn
```

Vérifie secrets, HTTPS, en-têtes de sécurité, services, signatures antivirus, sauvegardes et disque ; ne modifie rien.

## Reste à faire

- Domaine et certificat TLS réels, test de restauration sur le serveur cible (voir `docs/mise-en-service.md`).
- Chronométrer l'installation sur un serveur réellement vierge (ENF-10, objectif : moins d'une heure) ; en laboratoire avec cache Docker : 26 s.
