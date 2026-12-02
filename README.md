# Intranet du ministère

Intranet modulaire du Ministère des Infrastructures, des Transports Terrestres et Aériens (DSSI).

- `docs/cahier-des-charges.md` : cahier des charges complet (exigences, plan en 8 phases, recette).
- `docs/maquette/` : maquette de référence (voir `LISEZMOI.md` dans ce dossier).
- `docs/mise-en-service.md` : **guide pas à pas de mise en service** (installation depuis GitHub, HTTPS, antivirus hors ligne, sauvegardes, recette) ; `deploy/README.md` : installation, mise à jour, TLS ; `docs/operations.md` : sauvegarde, restauration, journaux ; `docs/security.md` ; `docs/accessibilite.md` ; `docs/recette.md` ; `docs/guide-agent.md` ; `docs/phase-6.md` : bilan de la phase 6.
- `docs/rooms.md` : module Réservation de salles ; `docs/training.md` : module Formations ; `docs/statistics.md` : module Statistiques.
- `docs/phase-3.md` : bilan de la phase 3 (partage de données, fichiers, antivirus) ; `docs/phase-3-plan.md` : plan et décisions.
- `docs/phase-4.md` : bilan de la phase 4 (outils informatiques, applications DSSI) ; `docs/phase-4-plan.md` : plan et décisions ; `docs/tools-api.md` : routes des deux modules.
- `docs/phase-5.md` : bilan de la phase 5 (recherche globale, import CSV, export du journal, paramètres, architecture) ; `docs/phase-5-plan.md` : plan et décisions ; `docs/search.md` : la recherche et comment l'étendre.
- `docs/support.md` : module Support informatique (cycle d'une demande, API, décisions) ; `docs/specifications-modules-complementaires.md` : propositions Support, Salles, Formations.
- `docs/documentation.md` : module Documentation (textes officiels et procédures : cycle, API, décisions).
- `docs/files.md` : fichiers du noyau (stockage, contrôle du dépôt, antivirus, quarantaine, téléchargement).
- `docs/phase-2.md` : bilan de la phase 2 ; `docs/phase-2-plan.md` : son plan et ses décisions.
- `docs/news-api.md` : API du module Actualités.
- `docs/jobs-notifications.md` : file de tâches et notifications du noyau.
- `docs/phase-1.md` : bilan de la phase 1 et reste à faire.
- `docs/administration.md` : utilisateurs, rôles, journal d'audit (API d'administration).
- `docs/modules.md` : mécanisme de modules, `npm run new:module`.
- `docs/auth.md` : authentification, sessions, CSRF, droits.
- `docs/data-model.md` : modèle de données du noyau.
- `docs/architecture.md` : décisions d'architecture (AD-01 à AD-10).
- `docs/phase-0.md` : bilan de la phase 0 et reste à faire.
- `CLAUDE.md` : consignes lues par Claude Code à chaque session.

## Structure

```
apps/api/               NestJS (squelette : GET /api/health)
apps/web/               React + Vite : connexion, menu venu de l'API, accueil, actualités, administration
packages/design-tokens/ couleurs, police, logo : seul endroit à modifier pour l'identité visuelle
packages/shared/        types partagés API / interface
deploy/                 Docker Compose (dev et déploiement), Nginx, guide d'installation
scripts/                contrôles automatiques des règles du projet
```

## Installer sur un serveur depuis GitHub

Le dépôt est privé : sur le serveur, s'authentifier auprès de GitHub (clé de déploiement en lecture seule ou jeton
d'accès). Seuls Git et Docker 24+ (plugin Compose 2.24+) sont requis.

```bash
git clone https://github.com/papamw/intranet-ministere.git intranet && cd intranet
deploy/scripts/install.sh --admin <matricule> <courriel> <prénom> <nom> DSSI
```

Puis HTTPS, antivirus, sauvegardes et recette : `docs/mise-en-service.md`. Pour installer une version précise,
`git checkout <étiquette>` avant `install.sh`.

## Démarrer (développement)

```bash
npm install
docker compose -f deploy/docker-compose.dev.yml up   # interface sur http://localhost:5173
```

## Commandes

| Commande                                    | Rôle                                                              |
| ------------------------------------------- | ----------------------------------------------------------------- |
| `npm test`                                  | tests unitaires (Vitest)                                          |
| `npm run test:e2e`                          | bout en bout (Playwright ; première fois : `npx playwright install chromium` dans `apps/web`) |
| `npm run test:fullstack`                    | parcours réel interface + API + base sur une pile Docker jetable   |
| `npm run test:a11y`                         | accessibilité (axe-core, six pages à 1440 px et 390 px)           |
| `npm run new:module <id>`                   | génère le squelette d'un module (voir `docs/modules.md`)           |
| `npm run lint && npm run typecheck`         | qualité (ESLint, Prettier, couleurs en dur, ressources externes)  |
| `npm run ci`                                | lint, typecheck, tests, build, audit des dépendances              |

L'intégration continue (`.github/workflows/ci.yml`) exécute ces mêmes commandes, plus la construction des images Docker.
