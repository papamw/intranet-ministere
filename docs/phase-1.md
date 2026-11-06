# Phase 1 — Noyau : bilan

Branche : `phase-1-noyau` (issue de `phase-0-fondations`). Exigences visées (section 10) : EF-01 à EF-03, EF-06, EF-07,
EF-60 à EF-63, EM-01 à EM-07, ES-01 à ES-03.

## Critère d'acceptation

> Un administrateur crée un agent, qui se connecte et voit uniquement les onglets de ses droits ; un module d'exemple
> généré par `new:module` apparaît dans le menu sans modifier le noyau, et disparaît quand on le désactive.

Démontré par deux tests automatiques :

- `npm run test:fullstack` (vraie pile Docker) : l'administrateur crée un agent depuis l'interface ; l'agent se connecte
  avec son mot de passe provisoire, doit le changer, puis ne voit que 5 onglets en bas (sans Administration) et 4
  emplacements en haut (sans « Réservation de salles », réservée aux éditeurs et administrateurs) ; `/admin` lui répond
  « Page introuvable » et l'API lui répond 403.
- `module-contract.integration.test.ts` : un module produit par `npm run new:module` s'inscrit seul, apparaît au menu,
  disparaît (routes en 404) quand l'administrateur le désactive, revient à la réactivation, puis est supprimé.

## Livré

| Domaine | Contenu | Document |
| ------- | ------- | -------- |
| Base de données | 11 tables du noyau (Prisma 7), journal d'audit en écriture seule (déclencheur SQL), file de tâches, seed idempotent | `docs/data-model.md` |
| Authentification | sessions par cookie, argon2id, blocage après 5 échecs, CSRF, mot de passe provisoire, gardes globaux, permissions nommées | `docs/auth.md` |
| Modules | manifeste, découverte, registre, menu `GET /api/menu`, activation à chaud (404 si désactivé), contrôle des imports, ablation, générateur `new:module`, suite de contrat commune | `docs/modules.md` |
| Administration (API) | utilisateurs, rôles et permissions, directions, consultation du journal | `docs/administration.md` |
| Interface | connexion, changement du mot de passe provisoire, menu venu de l'API, pages de module à la demande, menu utilisateur, page Administration (modules, utilisateurs, rôles, journal) | `docs/auth.md`, ce document |

## Vérifié

| Contrôle | Résultat |
| -------- | -------- |
| Tests API (PostgreSQL) | 162 |
| Tests unitaires de l'interface | 48 |
| Playwright, API simulée (1440 px et 390 px), axe-core compris | 67 |
| Parcours réel interface + API + base (Docker) | 8 |
| `npm run lint` (ESLint, Prettier, couleurs en dur, ressources externes, dependency-cruiser) | 0 erreur |
| `npm audit --audit-level=high` | 0 alerte |

Toutes les pages d'administration passent axe-core sans violation à 1440 px et à 390 px ; sur téléphone, les tableaux
défilent dans leur cadre et la page ne défile pas horizontalement.

## Écarts et décisions (à confirmer)

- **Menu** : l'onglet Administration est dans le même repère de navigation que les autres (pas de repère à part).
- **Rôles** : les quatre rôles de la section 2 sont fixes ; on ajuste leurs permissions, on n'en crée pas.
- **Permissions déjà nommées** par les manifestes : `news.publish`, `documents.upload`, `tools.manage`,
  `applications.manage` (tableau des droits, section 2). Les modules les affineront dans leurs phases.
- **Mot de passe provisoire** : généré (20 caractères) et montré une seule fois à l'administrateur ; à communiquer hors
  de l'intranet. Il n'y a pas d'envoi par courriel (aucun service de messagerie n'est défini).
- **Ablation (EM-03)** : le retrait d'un module est simulé à la découverte, pas par suppression physique du dossier ;
  la règle EM-01 (contrôle des imports) garantit qu'aucun autre code ne le cite.
- **Textes** : les textes ajoutés depuis la phase 1 sont dans `apps/web/src/i18n/fr.ts` (ENF-07) ; ceux du gabarit de
  la phase 0 (pied de page, libellés de la barre) restent à y migrer.
- **Heure** : le journal affiche les dates au format jj/mm/aaaa, fuseau Africa/Dakar. Le filtre par dates est pris en
  jours entiers UTC (identique à Dakar, UTC+0).

## Reste à faire

- **Phase 1** : rien de bloquant. À valider par la DSSI : liste des directions de départ, types de fichiers autorisés
  par défaut, textes des écrans.
- **Phase 2** : accueil réel, actualités, notifications (EF-05, EF-10 à EF-14, EF-20 à EF-25) ; recherche globale en
  phase 5 (le champ de la barre blanche est encore inactif).
- **Phase 5** : import CSV des utilisateurs (EF-62), export CSV du journal (EF-64), paramètres (EF-65), schéma
  d'architecture généré (EF-66 ; la carte « Architecture de la plateforme » existe déjà).
- **Phase 6** : TLS et cookie `Secure` par défaut, limitation de débit (ES-08), droits en lecture seule du compte
  applicatif sur `audit_log`, purge des sessions expirées (tâche de fond), retour du focus à l'élément déclencheur à la
  fermeture des panneaux, test manuel au clavier et avec NVDA (EA).
- **Intégration continue** : le workflow GitHub Actions n'a jamais tourné sur GitHub (branches non poussées depuis la
  phase 0).
