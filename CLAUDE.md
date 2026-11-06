# Intranet du ministère — consignes pour Claude Code

Référence : docs/cahier-des-charges.md (exigences EF, ES, EA, ENF) et docs/maquette/.
Pile : TypeScript partout ; apps/api (NestJS, Prisma, PostgreSQL), apps/web (React, Vite).

## Commandes
- Installer : npm install
- Démarrer en développement : docker compose -f deploy/docker-compose.dev.yml up
- Tests : npm test ; bout en bout : npm run test:e2e ; accessibilité : npm run test:a11y
- Qualité : npm run lint && npm run typecheck

## Règles
- Interface en français ; code et noms techniques en anglais.
- Couleurs, polices, logo : packages/design-tokens uniquement.
- Un module = un dossier + un manifeste ; il dépend du noyau, jamais d'un autre module.
- Droits vérifiés côté serveur, toujours. Journal d'audit pour toute action sensible.
- Aucune ressource externe au runtime (CDN, polices distantes, télémétrie).
- Ne pas inventer une exigence : en cas de doute, poser la question.
- Fin de phase : tests verts, documentation à jour, liste du reste à faire.
- Modularité : règles EM-01 à EM-07 du cahier des charges (contrôle des imports, test d'ablation, générateur new:module).
- Le module Assistant documentaire (IA) est réalisé en phase 7 ; prévoir les points d'extension dès le noyau.
- Phases : voir section 10 ; ne commencer une phase qu'après validation de la précédente.
