# Phase 3 — Partage de données : bilan

Branche : `phase-3-partage-donnees`. Exigences visées : EF-30 à EF-37, ES-03, ES-05 ; reprises de la phase 2 :
pièces jointes et image des actualités (EF-21, EF-22), « Documents récents » (EF-12), « document déposé dans mon
espace » (EF-05). Plan et décisions : `docs/phase-3-plan.md`.

**Statut : réalisée, critère d'acceptation vérifié le 10/11/2026** sur la pile réelle (Nginx, API, PostgreSQL, ClamAV).
En attente de votre validation avant la phase 4.

## Critère d'acceptation

> Un fichier infecté de test est mis en quarantaine ; un agent n'ouvre pas un fichier d'une autre direction.

Joué avec la pile réelle (`npm run test:fullstack`, test « phase 3 ») : le fichier EICAR déposé est détecté par le vrai
`clamd`, passe en quarantaine, n'est téléchargeable par personne, notifie le déposant, apparaît dans Administration >
Fichiers et au journal d'audit ; un fichier sain d'une direction se télécharge (`attachment`, `nosniff`) pour un collègue
et répond 404 à un agent d'une autre direction. Complété par les tests d'intégration (`files`, `documents`,
`attachments`) et `access.test.ts`.

## Livré

| Domaine | Contenu | Document |
| ------- | ------- | -------- |
| Noyau | stockage, contrôle du dépôt (liste blanche, type réel, taille), antivirus `clamd`, quarantaine et purge, téléchargement sûr, contrat 1.2.0 | `docs/files.md` |
| Partage de données (API) | espaces par direction et espace commun, dossiers, dépôt, niveaux d'accès (ministère, direction, restreint), versions, corbeille 30 jours, « Mes fichiers », notification, bloc « Documents récents » | `apps/api/src/modules/documents/README.md` |
| Partage de données (interface) | bibliothèque, dépôt par glisser-déposer, fiche, versions, « Mes fichiers », corbeille | idem |
| Lecture libre (AD-11) | l'information « ministère » se lit sans connexion | `docs/architecture.md` |
| Actualités | image à la une (PNG/JPEG) et dix pièces jointes, affichées une fois analysées | `docs/news-api.md` |
| Administration | section « Fichiers » : quarantaine, échecs, attente, relance, suppression | `docs/files.md` |

## Vérifié

| Contrôle | Résultat |
| -------- | -------- |
| Tests unitaires de l'interface | 107 |
| Playwright, API simulée (1440 px et 390 px) | 146 réussis, 10 ignorés (hors parcours réel) |
| Accessibilité (axe-core) | pages du Partage de données, des actualités et d'Administration > Fichiers sans violation |
| Typecheck, ESLint, Prettier | 0 erreur |
| Tests d'intégration de l'API (PostgreSQL, base neuve) | 356 réussis, 3 ignorés (ClamAV réel, `CLAMD_TEST_HOST`, couverts par le parcours réel) |
| Parcours réel Docker (acceptation) | 10 réussis sur 10 |

Les tests d'intégration partagent une base : relancés plusieurs fois sur la même base, celui de la file de modération
des actualités finit par dépasser sa page de 50 ; recréer la base pour un essai propre (comme l'intégration continue).

## Écarts et décisions (à confirmer)

- **Quarantaine** : conservation 30 jours (comme la corbeille), puis suppression tracée — à confirmer.
- **Signatures ClamAV en production** : miroir interne ou import manuel — à décider avant la phase 6.
- **Pièces jointes d'une actualité** : l'image et les fichiers se déposent sur une publication existante
  (enregistrer le brouillon d'abord). Un fichier est modifiable tant que la publication l'est.
- **Liste blanche** de départ : pdf, docx, xlsx, pptx, odt, ods, odp, txt, csv, zip, png, jpg — à confirmer par la DSSI.
- Les audits de téléchargement d'une pièce jointe ne tracent pas les visiteurs non connectés (AD-11).

## Reste à faire

- Ajouter un parcours e2e des pièces jointes d'actualité (envoi réel d'un fichier) à `fullstack.spec.ts`.
- Phase 6 : signatures ClamAV hors ligne, essai manuel au clavier et avec NVDA des nouvelles pages.
