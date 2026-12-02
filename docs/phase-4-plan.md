# Phase 4 — Outils et applications : plan

Exigences visées (section 10) : EF-40 à EF-45 (outils), EF-50 à EF-55 (applications), ES-06.

Critère d'acceptation : _un outil est ajouté, téléchargé et son empreinte vérifiée avec `certutil` ; une application est
créée et son lien s'ouvre._

**Statut : réalisée, acceptation vérifiée** — bilan dans `docs/phase-4.md` (écarts par rapport à ce plan inclus).

## Ce que la phase 4 réutilise du noyau

Rien de nouveau dans le noyau : le stockage, l'analyse antivirus, le téléchargement sûr et les notifications de la
phase 3 suffisent. Un outil est un fichier du noyau (`registerOwner('tools', …)`) ; un module n'importe jamais un autre
module (EM-01).

| Besoin | Réalisation |
| ------ | ----------- |
| Binaire d'un outil (ES-06) | dépôt par l'administrateur seul, via `FilesService` ; SHA-256 calculé par le serveur (déjà fait par le noyau), jamais saisi ; analysé par `clamd` avant d'être servi |
| Taille des binaires | le plafond `files.max_size_mb` (100 Mo) est la limite des outils aussi ; un « pack recommandé » plus gros demande de le relever (paramètre + Nginx), à décider |
| Compteurs d'usage | table `compteurs_usage` (objet, type, jour, nombre) dans chaque module : téléchargements d'outils, clics sur les applications |
| Notifications | demande de logiciel / idée → administrateurs ; réponse → demandeur |

## Décisions prises

| Question | Décision |
| -------- | -------- |
| Qui télécharge un outil ? | ~~Agents connectés seulement~~ → **Tout le monde, sans connexion** (décision du 10/11/2026 : les outils validés sont à la portée de chacun). Le téléchargement est compté et tracé (au nom de l'agent s'il est connecté, sinon avec l'adresse IP) |
| « Guide d'utilisation » d'une application (EF-52) | **Adresse seulement** (interne ou externe), saisie par l'administrateur ; aucun lien avec le module Partage de données |
| Demandes de logiciel (EF-45) et idées (EF-55) | **Écrans dans chaque module** pour l'administrateur (statut, réponse) **et notification** ; le demandeur est notifié de la réponse |

## Données

| Table | Module | Contenu |
| ----- | ------ | ------- |
| `tools_tools` | Outils | nom, abréviation, catégorie, description, plateformes, mis en avant (pack), actif |
| `tools_versions` | Outils | outil, version, fichier stocké, taille, SHA-256, publiée le ; toutes conservées, la dernière affichée |
| `tools_categories` | Outils | Bureautique, Sécurité, Réseau, Développement, Pilotes (filtres EF-40) ; gérées par l'administrateur |
| `tools_requests` | Outils | demandeur, intitulé, justification, statut (reçue, en étude, acceptée, refusée), réponse |
| `tools_usage` | Outils | outil, jour, nombre de téléchargements |
| `applications_apps` | Applications | nom, abréviation, domaine, description, service responsable, adresse d'accès, adresse du guide, statut (production, test, maintenance), ordre, visible |
| `applications_domains` | Applications | Administration, Suivi et pilotage, Ressources humaines, Support (filtres EF-50) ; gérés par l'administrateur |
| `applications_ideas` | Applications | auteur, texte, statut, réponse |
| `applications_usage` | Applications | application, jour, nombre de clics |

Références vers `stored_files` et `users` sans clé étrangère (AD-03).

## Règles

- Droits (section 2) : `tools.read` et `applications.read` (tous, y compris visiteurs pour la lecture), `tools.manage` et `applications.manage` (administrateur), `tools.request` / `applications.suggest`
  (agent connecté).
- Ajout ou retrait d'un outil, nouvelle version, changement d'une fiche : administrateur seul, vérifié côté serveur et
  tracé au journal d'audit. Téléchargement tracé (EF-41).
- Une version non `clean` n'est jamais servie ni listée aux agents ; l'administrateur la voit avec son état.
- Application en maintenance : bouton désactivé dans l'interface **et** accès refusé par l'API de comptage (EF-53).
- Les adresses d'accès et de guide sont validées (http/https seulement) ; le clic ouvre un nouvel onglet avec
  `rel="noopener noreferrer"`.

## Étapes

1. **Outils, API** — catégories, outils, versions (dépôt, retrait), téléchargement compté et audité, empreinte et
   commandes de vérification, pack recommandé, demandes et réponses, notifications, manifeste.
2. **Outils, interface** — page de la maquette (cartes, filtres, pack recommandé, lien « Empreinte SHA-256 » avec les
   commandes `certutil` et `sha256sum`), formulaire de demande, administration d'un outil, version téléphone.
3. **Applications, API** — domaines, fiches (ordre, masquage, statut), clic compté, guide, idées et réponses,
   notifications, manifeste.
4. **Applications, interface** — page de la maquette (cartes, filtres par domaine, statut, bandeau « Proposer une
   idée »), administration des fiches, version téléphone.
5. **Tests** — droits par rôle, binaire refusé à un non-administrateur, empreinte égale au `sha256sum` du fichier
   déposé, version infectée jamais servie, compteurs, maintenance, adresses invalides, désactivation des modules (EM-02),
   e2e, axe-core, parcours réel Docker (critère d'acceptation).
6. **Documentation et bilan** — `docs/phase-4.md`, README des modules, reste à faire.

## À confirmer

- **Plafond de taille** pour le pack recommandé (relever `files.max_size_mb` et Nginx ?).
- **Liste des applications DSSI réelles** (case encore ouverte en section 11 ; les fiches de la maquette sont des
  exemples) : les données de départ resteront des exemples tant qu'elle n'est pas fournie.
- **Branche** : la phase 3 n'est pas fusionnée dans `main` ; la phase 4 peut partir de `phase-3-partage-donnees`.
