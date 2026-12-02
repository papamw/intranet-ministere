# API des modules Outils et Applications (phase 4)

Toutes les routes sont sous `/api`. Les droits sont vérifiés par le serveur (ES-03). « Lecture libre » : accessible sans
connexion (AD-11). Les corps d'erreur suivent le format commun (`message`, `errors`).

## Outils informatiques — `/api/tools`

| Route | Droit | Rôle |
| ----- | ----- | ---- |
| `GET /tools?category=` | `tools.read` (lecture libre) | Catalogue. Un agent ne voit que les outils actifs et leurs versions **saines** ; l'administrateur voit tout, avec l'état d'analyse et le nombre de téléchargements |
| `GET /tools/:id` | `tools.read` (lecture libre) | Fiche et liste des versions (`sha256`, taille, date) |
| `POST /tools` | `tools.manage` | Ajoute un outil (`name`, `abbreviation`, `categoryId`, `description`, `platforms`, `featured`) |
| `PATCH /tools/:id` | `tools.manage` | Modifie ; `active: false` retire du catalogue, `featured: true` en fait le pack recommandé (un seul) |
| `POST /tools/:id/versions` | `tools.manage` | `multipart/form-data` : champs `file` et `version`. L'empreinte est calculée par le serveur |
| `DELETE /tools/:id/versions/:versionId` | `tools.manage` | Supprime une version et son fichier |
| `GET /tools/:id/download` | `tools.read` (lecture libre : **sans connexion**) | Dernière version saine ; compte le téléchargement et l'inscrit au journal (sans nom pour un visiteur, avec l'adresse IP) |
| `GET /tools/:id/versions/:versionId/download` | `tools.read` (lecture libre) | Une version précise |
| `GET /tools/categories`, `POST`, `PATCH /:id`, `DELETE /:id` | lecture libre / `tools.manage` | Catégories (filtres) ; suppression refusée si elles contiennent des outils |
| `POST /tools/requests` | `tools.request` | Demande de logiciel (`title`, `justification`) ; notifie les administrateurs |
| `GET /tools/requests?status=&page=` | `tools.request` | L'administrateur voit toutes les demandes, un agent les siennes |
| `PATCH /tools/requests/:id` | `tools.manage` | `status` (`received`, `studying`, `accepted`, `refused`) et `response` ; notifie le demandeur |

Téléchargement : `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff` (une seule copie, posée par Nginx),
type de contenu fixé par le serveur. Un fichier non analysé, infecté ou en erreur répond **404**.

Formats acceptés pour un outil : `exe`, `msi`, `zip`, `7z`, `deb`, `rpm`, `iso` (type réel vérifié par signature). Ces
formats ne sont **jamais** admis par la liste blanche générale du noyau (`files.allowed_extensions`).

## Applications DSSI — `/api/applications`

| Route | Droit | Rôle |
| ----- | ----- | ---- |
| `GET /applications?domain=` | `applications.read` (lecture libre) | Fiches visibles, par ordre d'affichage. **L'adresse d'accès n'est donnée qu'à l'administrateur** |
| `POST /applications` | `applications.manage` | Crée une fiche. Adresses `url` et `guideUrl` : `http` ou `https` seulement, sans identifiant |
| `PATCH /applications/:id` | `applications.manage` | Modifie (statut, ordre, `visible: false` pour masquer…) |
| `GET /applications/:id/open` | `applications.read` (lecture libre : **sans connexion**) | Compte le clic puis répond **302** vers l'adresse. **403** si l'application est en maintenance, 404 si elle est masquée |
| `GET /applications/domains`, `POST`, `PATCH /:id`, `DELETE /:id` | lecture libre / `applications.manage` | Domaines (filtres) |
| `POST /applications/ideas` | `applications.suggest` | « Proposer une idée » (`title`, `description`) ; notifie les administrateurs |
| `GET /applications/ideas` | `applications.suggest` | L'administrateur voit toutes les idées, un agent les siennes |
| `PATCH /applications/ideas/:id` | `applications.manage` | Statut et réponse ; notifie l'auteur |

## Journal d'audit

`tools.created|updated|retired|restored`, `tools.version_added|version_removed`, `tools.downloaded` (nom, version,
empreinte), `tools.category_*`, `tools.request_created|request_answered`, `applications.created|updated`,
`applications.domain_*`, `applications.idea_created|idea_answered`. Les clics sur les applications ne sont comptés que
dans `applications_usage` (un compteur par jour), pas journalisés un à un.

## Notifications

`tools.requested`, `tools.request-answered`, `tools.quarantined` (fichier d'outil infecté, au déposant),
`applications.idea`, `applications.idea-answered`.
