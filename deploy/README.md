# Déploiement

Première version (phase 0). Le guide complet d'installation, de sauvegarde et de mise à jour est livré en phase 6 (ENF-10).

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

## Installation (préproduction, production)

```bash
cp .env.example .env        # puis remplacer les mots de passe et SESSION_SECRET (openssl rand -base64 48)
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

## Reste à faire (phases suivantes)

- TLS et nom de domaine (phase 6), en-têtes de sécurité complets (ES-07).
- Sauvegardes et restauration (ENF-04), antivirus ClamAV (phase 3).
