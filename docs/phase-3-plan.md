# Phase 3 — Partage de données : plan

Branche : `phase-3-partage-donnees`, issue de `phase-2-accueil-actualites` (la phase 2 n'est pas encore fusionnée dans
`main` ; la phase 3 s'appuie sur ses notifications, sa file de tâches et ses blocs d'accueil).

Exigences visées (section 10) : EF-30 à EF-37, ES-03, ES-05. Reprises de la phase 2 : pièces jointes et image des
actualités (EF-21, EF-22), bloc « Documents récents » (EF-12), notification « document déposé dans mon espace » (EF-05).

Critère d'acceptation : _un fichier infecté de test est mis en quarantaine ; un agent n'ouvre pas un fichier d'une autre
direction._

**Statut : réalisée, acceptation vérifiée** — bilan dans `docs/phase-3.md`.

## Ce que la phase 3 apporte au noyau

Les fichiers servent à deux modules (Partage de données, puis Actualités pour les pièces jointes ; plus tard Outils en
phase 4 et l'Assistant en phase 7). Un module n'importe jamais un autre module : le stockage et l'analyse sont donc
**dans le noyau**, et chaque module garde ses propres métadonnées et ses propres règles d'accès.

| Mécanisme | Réalisation |
| --------- | ----------- |
| `StorageService` (AD-08) | volume disque, nom de stockage aléatoire, SHA-256 calculé par le serveur, écriture en flux (pas de fichier entier en mémoire) ; interface prête pour un stockage compatible S3 |
| Contrôle du dépôt (ES-05) | liste blanche d'extensions (`files.allowed_extensions`), contrôle du type réel par signature binaire, taille maximale (`files.max_size_mb`), nom d'origine conservé en base seulement |
| Analyse antivirus (EF-34) | tâche `files.scan` sur la file `jobs` ; client `clamd` (protocole `INSTREAM`) ; états `pending`, `clean`, `infected`, `error` ; nouvelles tentatives si `clamd` ne répond pas ; un fichier n'est servi que s'il est `clean` |
| Quarantaine | fichier infecté déplacé hors de la zone servie, jamais téléchargeable ; déposant notifié ; événement au journal d'audit ; liste visible par l'administrateur |
| Téléchargement (ES-05) | `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, type de contenu fixé par le serveur ; le module décide de l'accès, le noyau sert le flux |
| Contrat du noyau 1.2.0 | `fileOwners` (le module déclare quels fichiers lui appartiennent, pour la purge et l'audit) ; version mineure, compatible avec les modules existants |

## Données

| Table | Où | Contenu |
| ----- | -- | ------- |
| `stored_files` | noyau | clé de stockage aléatoire, nom d'origine, taille, type réel, SHA-256, état d'analyse, résultat (nom du virus), déposant, module propriétaire, créé le |
| `documents_spaces` | module Partage | nom, direction (vide pour l'espace commun), ordre, actif ; créés au démarrage depuis la liste des directions (EF-30), modifiables par l'administrateur |
| `documents_folders` | module Partage | espace, dossier parent, nom ; supprimé le (corbeille) |
| `documents_files` | module Partage | espace, dossier, nom affiché, fichier stocké courant, niveau d'accès (`ministry`, `department`, `restricted`), déposant, supprimé le (corbeille) |
| `documents_file_versions` | module Partage | historique des fichiers stockés d'un document (EF-36) |
| `documents_file_access` | module Partage | liste nommée du niveau « Restreint » : un agent ou une direction par ligne |
| `documents_space_contributors` | module Partage | contributeurs désignés par l'administrateur pour l'espace commun |
| `news_attachments` | module Actualités | publication, fichier stocké, rôle (`image` ou `attachment`), ordre |

Les références vers `stored_files`, `users` et `departments` suivent la règle AD-03 (pas de clé étrangère entre un module
et le noyau).

## Règles d'accès (EF-33, ES-03)

Vérifiées par le serveur à chaque liste, lecture et téléchargement, en une seule fonction testée à part :

- **Ministère** : tout agent connecté.
- **Direction** : les agents de la direction propriétaire de l'espace.
- **Restreint** : le déposant, les agents nommés et les agents des directions nommées.
- **Administrateur** : tout (section 2).
- L'espace commun n'a pas de direction propriétaire : le niveau « Direction » n'y est pas proposé.
- Un fichier non `clean` n'est visible que par son déposant et l'administrateur (avec son état), et n'est jamais servi.
- Un fichier refusé répond **404**, pas 403, pour ne pas révéler son existence à qui devine l'adresse.

Dépôt et organisation (section 2) : le contributeur dépose et organise dans l'espace de sa direction ; il change le
niveau d'accès de ses propres dépôts ; l'administrateur fait tout. Droits : `documents.read`, `documents.upload`,
`documents.manage` (administrateur).

## Étapes

1. **Noyau : fichiers** — `StorageService`, `stored_files`, contrôle du dépôt, client `clamd`, tâche `files.scan`,
   quarantaine, service de téléchargement, purge des fichiers orphelins ; conteneur `clamd` dans les deux
   `docker-compose` (réseau interne seulement, ES-12) ; `client_max_body_size` de Nginx aligné sur le paramètre.
2. **Module Partage, API** — espaces, dossiers (création, renommage, déplacement), dépôt, liste filtrée par type et
   triée, pagination de 25 (EF-31), « Mes fichiers » (EF-37), versions (EF-36), corbeille 30 jours et purge
   automatique sur la file `jobs` (EF-35), niveaux d'accès, journal d'audit (dépôt, téléchargement, suppression,
   changement d'accès, quarantaine), notification, bloc d'accueil « Documents récents ».
3. **Actualités : pièces jointes et image** — dépôt via le noyau, affichage seulement une fois analysées ; l'accès suit
   celui de la publication.
4. **Interface** — page de la maquette (espaces, fil d'Ariane, filtres, tableau triable, pagination), zone de dépôt
   par glisser-déposer avec choix de l'espace et du niveau d'accès, progression et état d'analyse, dossiers, versions,
   corbeille, « Parcourir mes fichiers », version téléphone ; pièces jointes et image dans l'éditeur et la lecture des
   actualités ; liste de quarantaine dans Administration.
5. **Tests** — règles d'accès (table de cas par niveau et par rôle), adresse devinée (ES-03), liste blanche et type
   réel (fichier renommé), nom de stockage jamais dérivé du nom d'origine, en-têtes de téléchargement, EICAR mis en
   quarantaine avec le vrai `clamd`, `clamd` arrêté (le fichier reste en attente, rien n'est servi), corbeille et purge,
   désactivation du module (EM-02), e2e, axe-core, parcours réel Docker (critère d'acceptation).
6. **Documentation et bilan** — `docs/phase-3.md`, `docs/files.md`, README du module, reste à faire.

## Décisions prises

| Question | Décision |
| -------- | -------- |
| Qui dépose dans l'**espace commun du ministère** ? | **L'administrateur et les contributeurs qu'il désigne** pour cet espace (table `documents_space_contributors`) |
| **Liste blanche** de départ | **Ajouter `png` et `jpg`** (image des actualités) ; **garder `zip`** (ClamAV analyse le contenu des archives) |
| Destinataires de « **document déposé dans mon espace** » (EF-05) | **Les agents de la direction qui ont accès au fichier**, sauf le déposant ; aucune notification pour l'espace commun |
| **Signatures ClamAV** en production (pas d'accès externe, ENF-05) | Développement et intégration continue : `freshclam` au démarrage. Production : miroir interne ou import manuel (`cvdupdate`), **à décider avant la phase 6** |

**Lecture libre (décision du 09/11/2026)** : l'information « tout le ministère » se lit sans connexion ; la connexion
sert à agir et à lire ce qui est réservé. Réalisé avant l'interface du Partage de données ; voir `docs/architecture.md`,
AD-11.

Reste à confirmer : durée de conservation de la **quarantaine** (proposé : 30 jours comme la corbeille, puis
suppression tracée au journal d'audit).
