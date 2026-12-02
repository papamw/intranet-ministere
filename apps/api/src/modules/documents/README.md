# Module « Partage de données » (`documents`)

Espaces documentaires par direction, dossiers, niveaux d'accès par fichier, versions et corbeille (EF-30 à EF-37).

- **État** : API et interface réalisées (phase 3). Interface : `apps/web/src/modules/documents/` (bibliothèque,
  fiche d'un fichier, « Mes fichiers », corbeille, bloc d'accueil « Documents récents »).
- **Route de l'interface** : `/documents` ; routes de l'API sous `/api/documents/`.
- **Droits** :
  - `documents.read` : tous les rôles — consulter, télécharger selon le niveau d'accès ;
  - `documents.upload` : contributor, admin — déposer et organiser dans l'espace de sa direction, ou dans un espace
    commun où l'administrateur l'a désigné ;
  - `documents.manage` : admin — gérer les espaces et leurs contributeurs, tout voir, tout organiser.
- **Tables** : `documents_spaces`, `documents_space_contributors`, `documents_folders`, `documents_files`,
  `documents_file_versions`, `documents_file_access`. Le contenu des fichiers est dans le noyau (`stored_files`).
- **Notifications** : `documents.uploaded` (« Document déposé dans mon espace »), `documents.quarantined`.
- **Bloc d'accueil** : `recent-documents` (« Documents récents », 5 derniers accessibles, EF-12).
- **Tâches** : `documents.purge-trash` (toutes les 6 h) ; l'analyse antivirus est celle du noyau (`core.files.scan`).

## Règles d'accès (`access.ts`)

| Niveau    | Qui lit                                                                                 |
| --------- | --------------------------------------------------------------------------------------- |
| Ministère | tout agent connecté                                                                     |
| Direction | les agents de la direction propriétaire de l'espace (n'existe pas dans l'espace commun) |
| Restreint | les agents nommés et les agents des directions nommées                                  |

Toujours : le déposant et l'administrateur. Un fichier dont aucune version n'a passé l'analyse antivirus n'est
visible que d'eux deux. Tout refus de lecture répond **404** (ES-03). La même règle est appliquée en mémoire
(`canRead`) et en requête (`visibleWhere`) : la liste, le total et la pagination ne comptent jamais un fichier
interdit. Le niveau d'accès se change par le déposant ou l'administrateur ; dossiers, renommage, déplacement et
corbeille, par les contributeurs de l'espace.

## Routes

| Méthode             | Route                                                            | Droit        | Rôle                                                                                                                                                                |
| ------------------- | ---------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET                 | `/documents/spaces`                                              | read         | espaces visibles, avec `canContribute` et les niveaux proposés                                                                                                      |
| POST, PATCH         | `/documents/spaces[/:id]`                                        | manage       | créer, renommer, ordonner, désactiver un espace                                                                                                                     |
| GET, PUT            | `/documents/spaces/:id/contributors`                             | manage       | contributeurs désignés de l'espace commun                                                                                                                           |
| GET                 | `/documents/spaces/:id/files`                                    | read         | dossiers et fichiers d'un dossier : `folderId`, `type`, `sort`, `order`, `page`, `pageSize` (25)                                                                    |
| GET                 | `/documents/spaces/:id/name-check`                               | upload       | un fichier du même nom existe-t-il (avant d'envoyer)                                                                                                                |
| POST                | `/documents/spaces/:id/files`                                    | upload       | dépôt `multipart/form-data` : `file`, `accessLevel`, `folderId`, `restrictedUsers`, `restrictedDepartments` (identifiants séparés par des virgules), `replace=true` |
| POST                | `/documents/spaces/:id/folders`                                  | upload       | créer un dossier                                                                                                                                                    |
| GET                 | `/documents/mine`                                                | read         | « Parcourir mes fichiers » (EF-37), avec l'état de l'analyse                                                                                                        |
| GET                 | `/documents/files/:id`                                           | read         | fiche : versions, liste nommée (pour qui peut la changer), actions permises                                                                                         |
| GET                 | `/documents/files/:id/download`, `/versions/:versionId/download` | read         | téléchargement, tracé au journal                                                                                                                                    |
| PATCH               | `/documents/files/:id`                                           | read + règle | renommer (même extension), déplacer, changer le niveau d'accès                                                                                                      |
| DELETE, POST        | `/documents/files/:id`, `/files/:id/restore`                     | read + règle | corbeille et restauration                                                                                                                                           |
| PATCH, DELETE, POST | `/documents/folders/:id`, `/folders/:id/restore`                 | upload       | renommer, déplacer (sans cycle), corbeille avec le contenu, restauration                                                                                            |
| GET                 | `/documents/trash`                                               | read         | corbeille des espaces où l'on contribue, et ses propres fichiers                                                                                                    |
| GET                 | `/documents/recipients?q=`                                       | upload       | agents et directions pour la liste nommée                                                                                                                           |

## Versions (EF-36)

Un dépôt dont le nom existe déjà dans le dossier (sans tenir compte de la casse) répond **409** avec `existingId` ;
renvoyé avec `replace=true`, il devient une nouvelle version. La version servie est la dernière version **saine** :
une nouvelle version en attente ou infectée ne remplace pas la précédente. Le propriétaire reste le premier
déposant ; chaque version garde son déposant.

## Corbeille (EF-35)

Un dossier part à la corbeille avec tout son contenu et revient avec lui. Un élément restauré dont le dossier
parent n'existe plus revient à la racine ; un nom déjà repris entre-temps est refusé (409). Purge définitive après
30 jours : versions et fichiers stockés compris.

Contrat du module : `src/core/modules/manifest.ts`. Règles de modularité : EM-01 à EM-07 du cahier des charges.
