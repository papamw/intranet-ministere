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
cp .env.example .env        # puis remplacer les mots de passe
docker compose -f deploy/docker-compose.yml --env-file .env up -d --build
```

- Interface : `http://<serveur>:8080` (port réglable par `HTTP_PORT`).
- Seul Nginx est exposé. La base et l'API ne sont joignables que sur le réseau interne de Docker.
- Les conteneurs applicatifs et Nginx ne tournent pas en root.
- Contrôle de santé : `GET /api/health`.

## Reste à faire (phases suivantes)

- TLS et nom de domaine (phase 6), en-têtes de sécurité complets (ES-07).
- Sauvegardes et restauration (ENF-04), antivirus ClamAV (phase 3).
