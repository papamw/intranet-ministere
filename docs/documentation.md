# Documentation (textes officiels et procédures)

Exigences : DOC-01 à DOC-07 (`docs/specifications-modules-complementaires.md`, section 4). Code :
`apps/api/src/modules/documentation/`, `apps/web/src/modules/documentation/`.

## Cycle d'un texte

`Brouillon` → `En vigueur` → `Abrogé`.

- Un texte naît **brouillon** : invisible des lecteurs (404 en liste, détail et fichier).
- **Publier** exige un fichier **sain** : sans fichier ou pendant l'analyse antivirus, 409 ; fichier infecté, 409.
- Un texte peut **remplacer** un autre (`replacesId`). À la publication du nouveau, l'ancien « en vigueur » passe
  « abrogé » ; les deux se renvoient l'un à l'autre. Un texte ne se remplace pas lui-même et le remplacement ne peut pas
  former de boucle (400).
- **Abroger** (texte en vigueur) ; **remettre en brouillon** (texte publié ou abrogé) ; **supprimer** seulement un
  brouillon. Un texte abrogé reste lisible et téléchargeable.
- Si le fichier d'un texte publié est remplacé par un fichier infecté, le texte repasse en brouillon et le déposant est
  notifié : rien n'est servi.

## API (préfixe `/api/documentation`, session obligatoire)

| Méthode et route | Droit | Rôle |
| --- | --- | --- |
| `GET /texts?q&kind&status&year&scope=published\|all&page&pageSize` | `documentation.read` (`scope=all` : `manage`) | liste paginée, du plus récent au plus ancien ; `q` ignore casse et accents |
| `GET /years` | `documentation.read` | années présentes (filtre) |
| `POST /texts` | `documentation.manage` | crée un brouillon |
| `GET /texts/:id` | `documentation.read` | détail, historique ; un brouillon seulement pour un responsable |
| `PATCH /texts/:id` | `documentation.manage` | modifie (un champ à `null` est vidé) |
| `DELETE /texts/:id` | `documentation.manage` | supprime un brouillon |
| `POST /texts/:id/publish` `/repeal` `/unpublish` | `documentation.manage` | changements de statut |
| `POST /texts/:id/file` (multipart, champ `file`) | `documentation.manage` | joint ou remplace le fichier |
| `GET /texts/:id/file` | `documentation.read` | téléchargement ; **404 tant que le fichier n'est pas sain** ; compté et tracé |

Types : `law`, `decree`, `order`, `circular`, `procedure`, `guide`, `other`. Dates au format `AAAA-MM-JJ`.
Le compteur de téléchargements n'est montré qu'aux responsables.

## Décisions prises (valeurs par défaut de la proposition)

- Lecture réservée aux **agents connectés** (pas de lecture libre pour les visiteurs).
- Pas de nouveau rôle : « responsable » = permission `documentation.manage`, donnée par défaut aux rôles `editor` et
  `admin`.
- **Un fichier par texte** (pas d'annexes) ; types de texte fixes.
- Pas de notification de nouveau texte ; pas d'indexation du contenu des fichiers (phase 7).
- Activé par défaut à l'installation ; une instance existante garde son état (Administration > Modules).

## Tests

API avec base : `documentation.integration.test.ts` (accès, brouillons, publication, antivirus, remplacement, filtres,
tri, téléchargements, recherche, journal). Interface : `documentation.test.tsx`. Bout en bout :
`e2e/documentation.spec.ts`, audits axe de cinq pages, et le parcours réel de `fullstack.spec.ts` (ClamAV réel).

## Reste à faire

- La page de détail ne se rafraîchit pas seule pendant l'analyse du fichier : recharger la page.
- Essai manuel au clavier et avec NVDA (`docs/accessibilite.md`).
- Si la DSSI le veut : lecture libre, annexes, aperçu en ligne du PDF.
