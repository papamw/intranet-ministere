# Module « Actualités et annonces » (`news`)

Publication et validation des communications internes : actualités, annonces, notes de service, agenda.

- **État** : API et interface réalisées (phase 2) ; image et pièces jointes ajoutées en phase 3 (`docs/news-api.md`). Documentation des routes : `docs/news-api.md` ; bilan : `docs/phase-2.md`.
- **Interface** : `apps/web/src/modules/news/` (page chargée à la demande, éditeur de texte riche chargé uniquement sur la page de rédaction, blocs d'accueil dans `home-blocks.tsx`).
- **Route de l'interface** : `/actualites` ; routes de l'API sous `/api/news/`.
- **Droits** :
  - `news.read` : lire les publications publiées, les catégories et l'agenda (tous les rôles) ;
  - `news.submit` : rédiger et soumettre à validation (contributeur de direction, éditeur, administrateur) ;
  - `news.publish` : valider, publier, refuser, archiver, épingler, corriger ; gérer l'agenda (éditeur, administrateur) ;
  - `news.manage` : gérer les catégories, supprimer les brouillons d'autrui (administrateur).
- **Tables** : `news_posts`, `news_counters`, `news_events`, `news_attachments` (`apps/api/prisma/schema/modules/news.prisma`) ; la table `categories` est celle du noyau (`kind = 'news'`).
- **Événements** : aucun publié ni écouté.
- **Notifications émises** : `news.submitted` (aux éditeurs), `news.published` (à tous, une seule fois), `news.rejected` (à l'auteur), `news.quarantined` (au déposant d'un fichier infecté).
- **Blocs d'accueil déclarés** : `pinned` (« À la une »), `recent-news`, `agenda` — consommés par la page d'accueil.
- **Tâches de fond** : `news.release` (notification d'une publication devenue visible, y compris différée), `news.archive-expired` (archivage des annonces expirées).
- **Paramètres** : aucun.

Circuit : brouillon → soumise → publiée ou refusée (motif) → archivée. L'éditeur qui valide n'est jamais l'auteur.
Contrat du module : `src/core/modules/manifest.ts`. Règles de modularité : EM-01 à EM-07.
