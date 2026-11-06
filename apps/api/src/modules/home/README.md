# Module « Accueil » (`home`)

Page d'accueil : salutation, annonce épinglée, accès rapides, blocs des modules actifs.

- **État** : module du noyau (toujours actif) ; API et page de l'interface réalisées (phase 2).
- **Route de l'interface** : `/` ; routes de l'API sous `/api/home/`.
- **Droits** : `home.read` (tous les rôles), `home.manage` (administrateur : accès rapides).
- **Tables** : aucune ; l'ordre des accès rapides est le paramètre `home.quick_links`.
- **Événements** : aucun.
- **Paramètres** : `home.quick_links` (liste ordonnée d'identifiants de modules ; absent = ordre du menu).

## Blocs

Un module déclare ses blocs dans son manifeste (`homeBlocks`) et inscrit leur fournisseur auprès de `HomeBlockRegistry`
(noyau). `GET /api/home` n'interroge que les blocs des modules **actifs et visibles de l'utilisateur** (EF-14) ; la panne
d'un bloc le marque `error: true` sans casser la page. L'Accueil ne connaît aucun module par son nom.

Blocs fournis : `news.pinned`, `news.recent-news`, `news.agenda` (module Actualités). `documents.recent-documents`
(EF-12) arrivera avec le module Partage de données (phase 3).

Contrat du module : `src/core/modules/manifest.ts`. Règles de modularité : EM-01 à EM-07.

## Actions et convention d'affichage

- **Actions** : un module inscrit un bouton d'en-tête (`HomeBlockRegistry.registerAction`) avec le droit requis ; l'Accueil
  ne l'affiche qu'aux utilisateurs qui le détiennent, et seulement si le module est actif (`news` : « Publier une actualité »).
- **Blocs** : les blocs d'ordre **inférieur à 10** s'affichent au-dessus des accès rapides (« À la une ») ; les autres
  dans la colonne `main` ou `side` de leur déclaration. Côté interface, le composant d'un bloc est exporté par
  `apps/web/src/modules/<id>/home-blocks.tsx` ; le noyau le charge par motif, sans nommer le module.
