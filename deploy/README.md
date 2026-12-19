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

Seuls Git et Docker (24+, plugin Compose) sont requis sur le serveur. Le dépôt GitHub est public : aucune authentification
n'est nécessaire pour le cloner.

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
En préproduction et en production, placer un proxy HTTPS devant Nginx avant d’ouvrir l’accès aux agents.
Conserver `COOKIE_SECURE=true` et limiter l’accès au port HTTP publié au proxy de confiance. Si le proxy
réside sur un autre hôte, protéger également la liaison entre le proxy et Nginx.

Pour les essais HTTP locaux, utiliser la pile de développement avec des comptes et des données de test.

### Premier administrateur

```bash
docker compose -f deploy/docker-compose.yml --env-file .env run --rm migrate \
  npx tsx scripts/create-admin.ts <matricule> <courriel> <prénom> <nom> [code-direction]
```

Le mot de passe provisoire est affiché une seule fois (ou fourni par `ADMIN_PASSWORD`) ; l'administrateur doit le
changer à sa première connexion. Détails : `docs/auth.md`.

### Accès

- Interface accessible aux agents : `https://<nom-dns-intranet>` via le proxy HTTPS.
- Port HTTP utilisé en amont par le proxy : `8080` par défaut, réglable par `HTTP_PORT`.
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
