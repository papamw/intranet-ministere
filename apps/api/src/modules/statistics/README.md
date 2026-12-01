# Module « Statistiques » (`statistics`)

Publications de la branche statistiques : rapports, annuaires, bulletins, tableaux de données.
API et décisions : `docs/statistics.md`.

- **État** : actif (v0.1.0). Route de l'interface : `/statistiques` ; routes de l'API sous `/api/statistics/`.
- **Accès** : lecture et téléchargement ouverts à tous, visiteurs compris ; brouillons réservés aux responsables.
- **Droits** :
  - `statistics.read` — consulter et télécharger (visiteur et tous les rôles) ;
  - `statistics.manage` — désigner les responsables, et publier (administrateur).
  - Les **agents désignés** (liste du module) publient sans autre droit.
- **Tables** : `statistics_publications`, `statistics_managers`.
- **Événements (notifications)** : `statistics.quarantined` (déposant d'un fichier infecté).
- **Journal d'audit** : `statistics.created`, `updated`, `published`, `unpublished`, `deleted`, `file_added`,
  `file_downloaded`, `manager_added`, `manager_removed`.
- **Recherche** : les publications publiées seulement (titre, résumé).
- **Paramètres** : aucun.

Contrat du module : `src/core/modules/manifest.ts`. Règles de modularité : EM-01 à EM-07 du cahier des charges.
