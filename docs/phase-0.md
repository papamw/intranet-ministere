# Phase 0 — Fondations : bilan

Branche : `phase-0-fondations`. Exigences visées : ENF-05, ENF-09 (section 10 du cahier des charges).

## Livré

- Monorepo npm (`apps/api`, `apps/web`, `packages/design-tokens`, `packages/shared`, `deploy`).
- Jetons de design (10 jetons officiels + jetons issus de la maquette), logo provisoire, IBM Plex Sans 400/500/600/700 embarquée.
- Gabarit web : barre verte, onglets en briques, barre blanche (recherche, cloche, profil), menu burger sous 1280 px, six pages vides, lien « Aller au contenu ».
- API NestJS minimale : `GET /api/health`.
- Docker : `deploy/docker-compose.dev.yml` (développement) et `deploy/docker-compose.yml` (Nginx, API, PostgreSQL ; seul Nginx est exposé, aucun conteneur applicatif en root).
- Intégration continue GitHub Actions (qualité, tests, build, audit, e2e, accessibilité, images Docker) et `npm run ci`.

## Vérifié

| Contrôle                                    | Résultat                                           |
| ------------------------------------------- | -------------------------------------------------- |
| Tests unitaires (web 7, API 1)              | verts                                              |
| E2E Playwright (1440 px et 390 px)          | verts : géométrie des briques, menu mobile, 0 requête externe |
| axe-core (six pages × 2 largeurs + menu)    | 0 violation                                        |
| `docker compose -f deploy/docker-compose.yml up` | gabarit servi sur le port 8080, `/api/health` OK, CSP sans violation |
| `docker compose -f deploy/docker-compose.dev.yml up` | interface :5173, API :3000, proxy `/api` OK  |
| `npm audit --audit-level=high`              | 0 alerte (3 alertes faibles, outil de développement) |

## Écarts et décisions (à confirmer)

- **5ᵉ onglet du haut** : « Assistant documentaire » (désactivé), à la place de « Foire aux questions » de la maquette.
- **Seuil mobile** : 1280 px inclus (`max-width:1280px`), comme la maquette.
- **Onglets sans icône** (section 4), alors que le HTML de la maquette en contient (masquées par son CSS).
- **Pied de page** discret ajouté (non présent dans la maquette) pour le repère `footer` d'EA-03.
- **Modules complémentaires** : rendus en `span aria-disabled` avec la mention « bientôt disponible » pour lecteurs d'écran.
- **Conformité à la maquette** mesurée (tailles, décalages, couleurs) et non par comparaison d'images : la maquette n'est pas exécutable (`support.js` absent, polices distantes).
- **Prisma retiré pour l'instant** : aucun modèle avant la phase 1, et la version stable avait des alertes élevées. À réintroduire en phase 1 (choisir la version à ce moment).
- **API en modules ES** (NestJS 12) ; relative imports avec extension `.js`.

## Reste à faire

- Phase 1 : `GET /api/menu`, mécanisme de modules, Prisma + PostgreSQL, authentification.
- EA-04 : contraste `#E3EFE8` sur `#136B47` mesuré par axe-core sans erreur ; à revalider avec les couleurs institutionnelles.
- Règle EM-01 (dependency-cruiser) et test d'ablation : phase 1.
- TLS, nom de domaine, en-têtes de sécurité complets : phase 6. Le conteneur PostgreSQL démarre en root puis exécute le serveur sous l'utilisateur `postgres` (comportement de l'image officielle).
- Logo et couleurs officiels, sur demande de la DSSI.
- Tests Playwright pas encore exécutés sur GitHub Actions (pipeline non poussé).
