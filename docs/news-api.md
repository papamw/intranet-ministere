# API du module Actualités (phase 2)

Exigences : EF-05 (notifications émises), EF-13, EF-20 à EF-25. Code : `apps/api/src/modules/news/`.
Toutes les routes exigent une session ; les modifications exigent le jeton CSRF. Un module désactivé répond 404.

## Circuit de validation (EF-23)

```
brouillon ──soumettre──▶ soumise ──publier──▶ publiée ──archiver──▶ archivée
    ▲  ▲                    │                    │                      │
    │  └──── retirer ───────┤                    └──── restaurer ◀──────┘
    └──── corriger le texte ┴── refuser (motif) ──▶ refusée
```

- L'**auteur** (permission `news.submit`) rédige, modifie, soumet, retire sa soumission, supprime son brouillon ou son texte refusé.
- Un **éditeur différent de l'auteur** (`news.publish`) publie ou refuse avec motif. Ce « quatre yeux » est vérifié par le serveur : un éditeur qui a rédigé une publication reçoit 403 en tentant de la valider.
- Un texte refusé, une fois corrigé par son auteur, redevient un brouillon et se soumet de nouveau.
- 403 = vous n'avez pas ce droit ; 409 = l'état de la publication ne le permet pas ; 404 = publication invisible pour vous (on ne révèle pas son existence).

## Routes

| Route | Droit | Rôle |
| ----- | ----- | ---- |
| `GET /api/news` | `news.read` | publications visibles : publiées, date échue, non expirées ; plus récentes d'abord ; `category`, `page`, `pageSize` (≤ 50) |
| `GET /api/news/mine` | `news.submit` | mes publications, tous états ; `status` |
| `GET /api/news/moderation` | `news.publish` | file des éditeurs ; `status` (défaut `submitted`, les plus anciennes d'abord) |
| `GET /api/news/:id` | `news.read` | lecture : corps assaini, auteur, catégorie, `reference`, `versions`, `abilities` (actions possibles pour l'appelant) |
| `POST /api/news` | `news.submit` | crée un brouillon : `title`, `body`, `categoryId`, `expiresAt?` |
| `PATCH /api/news/:id` | `news.read` + règles | modifie titre, corps, catégorie, date de fin |
| `POST /api/news/:id/submit` · `withdraw` | `news.submit` | soumettre · retirer la soumission |
| `POST /api/news/:id/publish` | `news.publish` | `publishAt?` (différée), `pinned?`, `expiresAt?` |
| `POST /api/news/:id/reject` | `news.publish` | `reason` (3 à 500 caractères) |
| `POST /api/news/:id/archive` · `restore` | `news.publish` | archiver · restaurer (`expiresAt` future exigée si la date de fin est passée) |
| `POST /api/news/:id/pin` | `news.publish` | `pinned` : une seule annonce « à la une » à la fois (EF-10) |
| `POST /api/news/:id/correct` | `news.publish` | crée la version suivante d'une publication publiée (EF-24) |
| `DELETE /api/news/:id` | règles | brouillon ou texte refusé, par l'auteur ou un gestionnaire (`news.manage`) |
| `GET /api/news/categories` | `news.read` | catégories (EF-20) avec le nombre de publications |
| `POST` · `PATCH` · `DELETE /api/news/categories[/:id]` | `news.manage` | gestion par l'administrateur ; doublon 409 ; suppression refusée si utilisée |
| `GET /api/news/events` | `news.read` | événements à venir, les plus proches d'abord ; `limit`, `from` |
| `POST` · `PATCH` · `DELETE /api/news/events[/:id]` | `news.publish` | agenda (EF-13) : `title`, `date` (AAAA-MM-JJ), `time?` (HH:MM), `location?` |

## Règles notables

- **Texte riche** (ES-04) : sous-ensemble sûr — titres, gras, italique, listes, liens (`http`, `https`, `mailto`), citations. Scripts, styles, images, formulaires, attributs d'événements et `javascript:` sont retirés **avant l'enregistrement et avant chaque affichage**. Un texte qui devient vide après assainissement est refusé.
- **Publication différée** (EF-22) : `publishAt` futur → publiée mais invisible (et sans notification) jusqu'à la date ; l'éditeur la voit marquée `scheduled`.
- **Archivage automatique** (EF-25) : une annonce disparaît de la liste dès sa date de fin ; la tâche `news.archive-expired` (toutes les 10 minutes) la passe à « archivée » et l'écrit au journal d'audit.
- **Notes de service** (EF-24) : une catégorie « numérotée » (« Notes de service » par défaut) attribue à la publication un numéro par année, consécutif, de façon atomique (`N° 12/2026`). Une note publiée n'est plus modifiable : `correct` crée la version suivante (même numéro, `— version 2`), à faire valider par un autre éditeur ; à sa publication l'ancienne version est archivée mais reste consultable, avec un lien vers la nouvelle.
- **Notifications** (EF-05) : `news.submitted` aux éditeurs (sauf l'auteur) ; `news.published` à tous les comptes actifs sauf l'éditeur qui publie, une seule fois, par la file de tâches ; `news.rejected` à l'auteur avec le motif.
- **Audit** (EF-06) : `news.created`, `updated`, `submitted`, `withdrawn`, `published`, `rejected`, `archived`, `restored`, `pinned`, `unpinned`, `corrected`, `deleted`, et les actions de catégories et d'agenda.

## Reste à faire (phase 2)

- Page d'accueil (`GET /api/home`) qui assemble les blocs `pinned`, `recent-news`, `agenda`.
- Pages de l'interface : liste, lecture, éditeur de texte riche, file de validation, agenda ; cloche de notifications.
- Pièces jointes et image : phase 3 (fichiers et antivirus).
