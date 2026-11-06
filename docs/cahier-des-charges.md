# Cahier des charges — Intranet du ministère

Nov 6, 2026 · @Yo

## 1. Contexte et objectifs

Le ministère des Infrastructures, des Transports Terrestres et Aériens veut un intranet modulaire qui centralise l'information interne, le partage de documents et la distribution d'outils informatiques validés. La DSSI le pilote, l'héberge et le maintient ; Claude Code en réalise le développement à partir de ce cahier des charges et de la maquette de référence.

**Objectifs**

- Diffuser les actualités et annonces officielles à tous les agents, avec un circuit de validation.
- Remplacer les envois par courriel et les clés USB par des espaces documentaires par direction, avec droits d'accès.
- Distribuer les logiciels validés par la DSSI, chacun avec son empreinte SHA-256.
- Présenter les applications développées par la DSSI : description et lien d'accès.
- Aider les agents à retrouver l'information sur l'administration et les procédures grâce à un assistant conversationnel (IA) qui répond à partir des documents officiels, hébergé au ministère.
- Rester modulaire : chaque fonction est un module qui s'active, se désactive, s'ajoute ou se retire sans toucher au noyau ni aux autres modules (section 3).
- Fonctionner sur ordinateur, tablette et téléphone.

**Périmètre**

- Les six pages de la maquette : Accueil, Actualités et annonces, Partage de données, Outils informatiques, Applications DSSI, Administration.
- Le noyau commun : authentification, rôles et droits, recherche, notifications, journal d'audit, mécanisme de modules.
- Le module Assistant documentaire (IA), réalisé en phase 7 une fois la version 1 en service ; ses points d'extension sont prévus dès le noyau.

**Hors périmètre**

- Les autres modules complémentaires (Annuaire des agents, Support informatique, Réservation de salles, Formations) : seuls leurs emplacements existent dans le menu, désactivés.
- Messagerie instantanée, visioconférence, édition collaborative de documents.
- Application mobile native et accès depuis Internet (l'intranet reste sur le réseau du ministère).

**Documents de référence** : les fichiers de la maquette (`Main`, `Actualites`, `Documents`, `Outils`, `Applications`, `Admin`, et leurs versions mobiles) sont placés dans le dépôt, dossier `docs/maquette/`. La maquette fait foi pour la structure, la navigation et l'apparence ; son contenu est un exemple.

## 2. Utilisateurs et rôles

L'intranet distingue quatre rôles, repris de la page Administration de la maquette. Tout agent a un compte ; les droits s'additionnent (un agent peut être à la fois contributeur de sa direction et éditeur).

| Rôle | Qui | Ce qu'il fait |
| --- | --- | --- |
| Agent | Tout agent du ministère | Consulte les actualités, télécharge selon son niveau d'accès, utilise les applications. |
| Contributeur de direction | Agent désigné par sa direction | Dépose et organise les documents dans l'espace de sa direction. |
| Éditeur | Chargé de communication | Rédige, valide et publie les actualités et annonces. |
| Administrateur | DSSI | Gère modules, rôles, utilisateurs, catalogue d'outils, applications et paramètres du noyau. |

**Droits par action**

| Action | Agent | Contributeur | Éditeur | Administrateur |
| --- | --- | --- | --- | --- |
| Lire actualités et annonces | oui | oui | oui | oui |
| Publier une actualité | non | non | oui | oui |
| Lire un document de sa direction | oui | oui | oui | oui |
| Lire un document d'une autre direction | selon le niveau d'accès du document | idem | idem | oui |
| Déposer un document dans sa direction | non | oui | non | oui |
| Télécharger un outil du catalogue | oui | oui | oui | oui |
| Ajouter ou retirer un outil | non | non | non | oui |
| Consulter les applications DSSI | oui | oui | oui | oui |
| Gérer les applications DSSI | non | non | non | oui |
| Activer un module, gérer les rôles | non | non | non | oui |
| Consulter le journal d'audit | non | non | non | oui |

**Niveaux d'accès d'un document** : *Ministère* (tous les agents), *Direction* (la direction propriétaire seulement), *Restreint* (liste nommée d'agents ou de directions). Le niveau est choisi au dépôt et modifiable par le déposant et l'administrateur.

## 3. Architecture technique

L'application est un monolithe modulaire : un seul déploiement, un noyau commun et des modules indépendants branchés dessus. Tout est écrit en TypeScript, de la base au navigateur, pour limiter les langages à maintenir par la DSSI.

&#91;embedded content: architecture · noyau, modules, services\]

Les modules s'appuient sur le noyau (flèche vers la gauche) ; seuls Nginx et l'interface sont joignables par les agents, la base, le stockage, l'antivirus et le serveur IA restent dans le réseau interne.

| Couche | Choix | Justification |
| --- | --- | --- |
| Interface | React 18, Vite, TypeScript, React Router, TanStack Query | Pages et composants de la maquette, rendu rapide, un seul code pour ordinateur et mobile. |
| Style | Variables CSS (jetons de design) + CSS Modules, sans bibliothèque d'interface lourde | La maquette a son propre style ; logo et couleurs doivent se changer en un seul fichier. |
| API | NestJS (Node.js 22 LTS), REST JSON, documentation OpenAPI | Structure en modules native, injection de dépendances, validation des entrées. |
| Base de données | PostgreSQL 16, accès par Prisma, migrations versionnées | Robuste, recherche plein texte en français intégrée (pas de moteur de recherche à part). |
| Fichiers | Volume disque derrière une interface `StorageService` | Passage à un stockage compatible S3 possible plus tard sans toucher aux modules. |
| Analyse antivirus | ClamAV (conteneur `clamd`) | Tout fichier déposé est analysé avant d'être disponible. |
| Authentification | Sessions par cookie sécurisé ; interface OIDC prévue pour Keycloak/LDAP | Comptes locaux en version 1, raccordement à l'annuaire du ministère ensuite. |
| Déploiement | Docker Compose, Nginx en frontal avec TLS | Installation sur un serveur du ministère, sans service externe. |
| Qualité | Vitest, Playwright, axe-core, ESLint, Prettier | Tests unitaires, parcours de bout en bout et accessibilité automatisés. |
| Assistant IA (module) | Modèle de langage et modèle d'indexation open source, hébergés sur place derrière un serveur d'inférence ; index vectoriel pgvector dans PostgreSQL | Aucun document du ministère ne sort du réseau ; pas de base vectorielle supplémentaire à administrer. |

**Mécanisme de modules.** Chaque module vit dans son dossier, côté API et côté interface, et déclare un fichier manifeste : identifiant, nom affiché, version, route, icône, rangée d'onglet (`principale` ou `complementaire`), ordre, droits requis. Au démarrage, l'application inscrit les modules trouvés dans la table `modules`. Le menu est construit par l'API (`GET /api/menu`) à partir des modules activés et des droits de l'utilisateur. Un module dépend du noyau, jamais d'un autre module ; le noyau ne connaît aucun module par son nom.

**Contrat d'un module.** Tout ce qu'un module apporte à l'application passe par les points d'extension suivants ; il ne modifie jamais le code du noyau.

| Point d'extension | Ce que le module déclare |
| --- | --- |
| Manifeste | identifiant, nom, version, rangée d'onglet, ordre, route, version minimale du noyau, dépendances (le noyau seulement) |
| Routes API | contrôleurs regroupés sous `/api/<module>/` |
| Pages | routes React chargées à la demande : le code d'un module désactivé n'est jamais téléchargé |
| Droits | permissions nommées `<module>.<action>`, rattachées aux rôles par défaut |
| Base de données | tables préfixées du nom du module et migrations propres ; la désactivation conserve les données |
| Recherche | un fournisseur de recherche (interface `SearchProvider`) |
| Notifications | les types de notification qu'il émet |
| Accueil | des blocs que la page d'accueil affiche tant qu'il est actif |
| Administration | ses paramètres, affichés dans la page Administration |
| Journal d'audit | les actions à tracer |
| Événements | événements publiés et écoutés sur le bus interne du noyau ; jamais d'appel direct vers un autre module |

**Règles de modularité** (exigences EM, vérifiées automatiquement)

- EM-01 : le noyau ne cite aucun module ; un module ne dépend que du noyau. Une règle de contrôle des imports (dependency-cruiser) fait échouer l'intégration continue en cas de violation.
- EM-02 : désactiver un module retire son onglet, ses routes (réponse 404), ses blocs d'accueil et ses résultats de recherche ; ses données restent intactes et la réactivation les retrouve.
- EM-03 : test d'ablation : l'application démarre et passe ses tests avec n'importe quel module retiré du code.
- EM-04 : un module s'ajoute sans modifier le noyau. La commande `npm run new:module <nom>` génère le squelette (manifeste, routes, page, migration, tests) et le module apparaît dans l'administration.
- EM-05 : chaque module passe une suite de tests commune : manifeste valide, routes protégées par des permissions déclarées, désactivation et réactivation.
- EM-06 : les contrats du noyau (manifeste, `SearchProvider`, événements) sont versionnés ; un changement incompatible augmente la version majeure, et le démarrage refuse un module dont la version minimale du noyau n'est pas satisfaite.
- EM-07 : chaque module a son `README.md` : rôle, droits, tables, événements, paramètres.

**Structure du dépôt**

```
intranet/
  apps/
    api/            NestJS : src/core/ (auth, roles, search, notifications, audit, storage)
                             src/modules/ (actualites, documents, outils, applications, ...)
    web/            React : src/core/ (layout, menu, composants) et src/modules/
  packages/
    design-tokens/  couleurs, typographie, logo : le seul fichier à modifier pour l'identité visuelle
    shared/         types et schémas partagés API / interface
  docs/
    maquette/       fichiers de la maquette de référence
    cahier-des-charges.md
  deploy/           docker-compose.yml, nginx, scripts de sauvegarde
  CLAUDE.md         consignes de travail pour Claude Code
```

## 4. Maquette de référence et charte d'interface

Chaque page de l'application reproduit une page de la maquette ; la structure, la navigation et les proportions ci-dessous sont obligatoires, le texte affiché est un exemple.

| Page | Route | Fichier de maquette |
| --- | --- | --- |
| Accueil | `/` | `Main.dc.html` |
| Actualités et annonces | `/actualites` | `Actualites.dc.html` |
| Partage de données | `/documents` | `Documents.dc.html` |
| Outils informatiques | `/outils` | `Outils.dc.html` |
| Applications DSSI | `/applications` | `Applications.dc.html` |
| Administration | `/admin` | `Admin.dc.html` |

**Gabarit commun.** Une barre verte en haut contient le logo à l'extrême gauche et les onglets de navigation au centre. Sous elle, une barre blanche porte la recherche globale, la cloche de notifications et le nom de l'utilisateur. Le contenu de la page occupe le reste, avec 32 px de marge sur ordinateur.

**Navigation en briques.** Les onglets forment deux rangées empilées, comme les briques d'un mur :

- Rangée du bas : les modules principaux (Accueil, Actualités et annonces, Partage de données, Outils informatiques, Applications DSSI) puis Administration. Onglets à coins supérieurs arrondis (14 px).
- Rangée du haut : les modules complémentaires. Onglets entièrement arrondis (14 px), enfoncés de 16 px derrière la rangée du bas, de sorte que leur partie visible mesure 95 % de la hauteur d'un onglet du bas (44 px).
- Tous les onglets ont la même largeur (168 px) ; les deux rangées sont centrées sur le même axe.
- Effet de briques : la rangée du haut est décalée d'un demi-onglet (84 px). Quand l'écart de nombre d'onglets entre les deux rangées est impair (6 en bas, 5 en haut), le centrage donne ce décalage tout seul. S'il est pair, l'interface ajoute le décalage de 84 px.
- Onglet actif : fond blanc, texte vert foncé, gras. Survol : fond `#1B7D55`.
- Les onglets n'ont pas d'icône ; seul le libellé est affiché.

**Jetons de design** (fichier unique `packages/design-tokens`, repris tels quels dans le CSS)

| Jeton | Valeur | Usage |
| --- | --- | --- |
| `--vert-barre` | `#0A3D28` | Barre de navigation, texte sur fond blanc |
| `--vert-principal` | `#0E5A3A` | Boutons, onglets du haut, avatar |
| `--vert-onglet` | `#136B47` | Onglets du bas |
| `--vert-survol` | `#1B7D55` | Survol des onglets |
| `--or` | `#D9A520` | Logo provisoire, étiquettes d'accent |
| `--fond` | `#F4F6F2` | Fond des pages |
| `--fond-vert-pale` | `#E4F0E8` | Pastilles, pictogrammes de cartes |
| `--texte` | `#17211B` | Texte courant |
| `--texte-secondaire` | `#5A675F` | Texte d'appoint |
| `--bordure` | `#DDE3DA` | Contour des cartes |

Police : IBM Plex Sans (400, 500, 600, 700), embarquée dans l'application et non chargée depuis Internet. Cartes : fond blanc, contour 1 px, coins 14 px. Boutons : 44 px de hauteur minimum, coins 10 px.

**Personnalisation.** Le logo (fichier image remplaçable) et les couleurs ne sont définis qu'une fois, dans les jetons. Changer l'identité visuelle ne doit demander aucune modification dans les pages ni les composants.

## 5. Spécifications fonctionnelles par module

Chaque exigence porte un identifiant (EF-xx) repris dans les tests et les livrables. Priorité : **M** = indispensable à la version 1, **S** = souhaitable.

### 5.1 Noyau commun

| Id | Exigence | Prio |
| --- | --- | --- |
| EF-01 | Connexion par identifiant et mot de passe ; déconnexion ; session expirant après 30 minutes d'inactivité. | M |
| EF-02 | Premier accès : l'agent change son mot de passe provisoire. Mot de passe oublié : réinitialisation par l'administrateur. | M |
| EF-03 | Menu généré par `GET /api/menu` selon modules activés et droits (voir section 4). Un module désactivé disparaît du menu et ses routes répondent 404. | M |
| EF-04 | Recherche globale (barre du haut) dans les actualités, documents, outils et applications, limitée aux contenus que l'utilisateur a le droit de voir. Résultats groupés par type. | M |
| EF-05 | Cloche de notifications : compteur de non-lus, liste, marquage lu. Évènements : nouvelle annonce, document déposé dans mon espace, actualité soumise à validation (pour les éditeurs). | M |
| EF-06 | Journal d'audit : connexions, échecs, dépôts, téléchargements, suppressions, changements de rôle, activation de module. Consultable par l'administrateur, non modifiable. | M |
| EF-07 | Profil de l'utilisateur affiché en haut (« Prénom NOM », direction) et menu de déconnexion. | M |

### 5.2 Accueil

| Id | Exigence | Prio |
| --- | --- | --- |
| EF-10 | Salutation personnalisée (« Bonjour, Prénom ») et annonce épinglée en tête (note de service ou message prioritaire choisi par un éditeur). | M |
| EF-11 | Bloc « Accès rapides » : raccourcis vers les pages et modules actifs, ordre configurable par l'administrateur. | M |
| EF-12 | Blocs « Actualités récentes » (5 dernières publiées) et « Documents récents » (5 derniers accessibles à l'agent). | M |
| EF-13 | Bloc « Agenda » : événements à venir saisis par les éditeurs (date, heure, lieu). | S |
| EF-14 | Les blocs de l'accueil dépendent des modules actifs : un module désactivé retire son bloc. | M |

### 5.3 Actualités et annonces

| Id | Exigence | Prio |
| --- | --- | --- |
| EF-20 | Liste des publications, plus récentes d'abord, avec filtres par catégorie : Toutes, Notes de service, Ressources humaines, Informatique, Événements, Marchés et achats. Les catégories sont gérées par l'administrateur. | M |
| EF-21 | Page de lecture d'une publication : titre, catégorie, date, auteur, corps de texte mis en forme, pièces jointes. | M |
| EF-22 | Bouton « Publier une actualité » (éditeurs) : éditeur de texte riche, catégorie, image facultative, pièces jointes, épinglage, date de publication différée. | M |
| EF-23 | Circuit de validation : un contributeur ou un éditeur « soumet pour validation » ; un éditeur différent publie ou refuse avec motif. États : brouillon, soumise, publiée, refusée, archivée. | M |
| EF-24 | Notes de service numérotées automatiquement (N° par année), non modifiables après publication ; toute correction crée une nouvelle version visible. | S |
| EF-25 | Archivage automatique des annonces expirées à la date de fin choisie. | S |

### 5.4 Partage de données

| Id | Exigence | Prio |
| --- | --- | --- |
| EF-30 | Espaces documentaires : un par direction (Cabinet et Secrétariat général, Direction des routes, Direction des transports, Direction de l'aviation civile, DSSI) et un espace commun du ministère. Liste modifiable par l'administrateur. | M |
| EF-31 | Filtres par type : Tous les fichiers, Documents, Tableurs, Présentations, Données brutes. Tableau : type, nom, taille, propriétaire, date, accès ; tri par colonne ; pagination de 25 lignes. | M |
| EF-32 | Dépôt de fichiers par glisser-déposer ou sélecteur ; taille maximale 100 Mo par fichier (réglable) ; types autorisés selon une liste blanche définie par l'administrateur. | M |
| EF-33 | Chaque fichier a un niveau d'accès : Ministère, Direction ou Restreint (liste nommée). Les droits sont vérifiés à chaque lecture et chaque téléchargement, pas seulement dans l'interface. | M |
| EF-34 | Un fichier n'est disponible qu'après réussite de l'analyse antivirus ; sinon il est mis en quarantaine et le déposant est averti. | M |
| EF-35 | Dossiers dans un espace (création, renommage, déplacement) et suppression avec corbeille conservée 30 jours. | S |
| EF-36 | Versions d'un fichier : un nouveau dépôt du même nom propose de remplacer en conservant l'historique. | S |
| EF-37 | Bouton « Parcourir mes fichiers » : vue des fichiers que j'ai déposés. | M |

### 5.5 Outils informatiques

| Id | Exigence | Prio |
| --- | --- | --- |
| EF-40 | Catalogue d'outils en cartes : pictogramme (abréviation), nom, catégorie, description, plateformes, version, taille. Filtres : Tous, Bureautique, Sécurité, Réseau, Développement, Pilotes. | M |
| EF-41 | Bouton « Télécharger » : sert le fichier, compte le téléchargement, inscrit l'action au journal. | M |
| EF-42 | Lien « Empreinte SHA-256 » : affiche l'empreinte calculée à l'ajout de l'outil, avec la commande de vérification pour Windows (`certutil`) et Linux (`sha256sum`). | M |
| EF-43 | Encart « Pack recommandé » : archive unique du poste de travail standard, gérée comme un outil particulier mis en avant. | S |
| EF-44 | Administration d'un outil (administrateur) : ajout, nouvelle version, retrait, catégorie, plateformes ; chaque version conservée avec son empreinte, la dernière affichée par défaut. | M |
| EF-45 | Formulaire « Faire une demande » : un agent propose un logiciel ; la DSSI voit les demandes, change leur statut (reçue, en étude, acceptée, refusée) et répond. | S |

### 5.6 Applications DSSI

| Id | Exigence | Prio |
| --- | --- | --- |
| EF-50 | Fiches d'applications en cartes : pictogramme, nom, domaine, description, service responsable, adresse d'accès. Filtres par domaine (Administration, Suivi et pilotage, Ressources humaines, Support), gérés par l'administrateur. | M |
| EF-51 | Bouton « Accéder à l'application » : ouvre l'adresse dans un nouvel onglet ; le clic est compté. | M |
| EF-52 | Lien « Guide d'utilisation » : ouvre un document lié (fichier de l'espace DSSI ou adresse externe). | M |
| EF-53 | Statut de chaque application (en production, en test, en maintenance) affiché sur la carte ; une application en maintenance a son bouton désactivé. | S |
| EF-54 | Administration des fiches (administrateur) : création, modification, ordre d'affichage, masquage. | M |
| EF-55 | Bandeau « Proposer une idée » : formulaire adressé à la DSSI. | S |

### 5.7 Administration

| Id | Exigence | Prio |
| --- | --- | --- |
| EF-60 | Liste des modules installés avec nom, version, description, rôles destinataires et interrupteur d'activation. L'activation prend effet sans redémarrage. | M |
| EF-61 | Les modules du noyau (Accueil, Administration) ne peuvent pas être désactivés. | M |
| EF-62 | Gestion des utilisateurs : création, désactivation, direction, rôles, mot de passe provisoire ; import CSV. | M |
| EF-63 | Gestion des rôles et de leurs droits, avec les quatre rôles de la section 2. | M |
| EF-64 | Consultation et export CSV du journal d'audit, filtres par date, utilisateur, action. | M |
| EF-65 | Paramètres : nom du ministère, logo, durée de session, taille maximale des fichiers, types autorisés. | S |
| EF-66 | Schéma « Architecture de la plateforme » : vue schématique du noyau et des modules installés, générée depuis la table des modules. | S |

### 5.8 Modules complémentaires

Annuaire des agents, Support informatique, Réservation de salles et Formations apparaissent dans la rangée du haut, désactivés par défaut, avec la mention « bientôt disponible ». Leur spécification fera l'objet d'un cahier des charges séparé après la version 1. Un seul doit être réalisé dès la version 1 comme **module d'essai** pour prouver le mécanisme : l'Annuaire des agents, en lecture seule, alimenté par les comptes utilisateurs. L'Assistant documentaire (section 5.9) occupe le cinquième onglet de cette rangée ; il remplace le module « Foire aux questions » prévu à titre provisoire.

### 5.9 Assistant documentaire (module IA)

L'Assistant répond en français aux questions des agents sur l'administration, les procédures et le fonctionnement du ministère, en s'appuyant uniquement sur les documents officiels qu'on lui a confiés, et en citant ses sources. Il est hébergé au ministère : aucun document ni aucune question ne quitte le réseau.

**Principe.** Les documents de la base de connaissance sont découpés en passages et indexés. À chaque question, l'assistant retrouve les passages pertinents auxquels l'agent a droit, puis un modèle de langage rédige la réponse à partir de ces passages seulement.

| Id | Exigence | Prio |
| --- | --- | --- |
| EF-70 | Page « Assistant » (`/assistant`), onglet de la rangée du haut : zone de conversation, champ de saisie, exemples de questions, bouton « Nouvelle conversation ». | M |
| EF-71 | Base de connaissance organisée en collections (par exemple Textes réglementaires, Procédures internes, Circulaires et notes de service, Guides de l'agent), alimentées par des documents de l'espace Partage de données ou déposés directement par un documentaliste. Formats : PDF, DOCX, TXT, HTML. | M |
| EF-72 | Indexation automatique à l'ajout ou à la mise à jour d'un document ; statut visible (en attente, indexé, en erreur) ; réindexation à la demande. Les PDF scannés passent par la reconnaissance de caractères (OCR). | M |
| EF-73 | Chaque réponse cite ses sources : titre du document, version ou date, page, lien qui ouvre le document. Sans source suffisante, l'assistant répond « Je n'ai pas trouvé la réponse dans les documents du ministère » et propose la recherche ou le service concerné. | M |
| EF-74 | Droits respectés : l'assistant ne retrouve et ne cite que les passages des documents que l'agent a le droit de lire (niveau Ministère, Direction ou Restreint). | M |
| EF-75 | Conversation : les questions de suivi sont comprises dans leur contexte ; historique privé de chaque agent, qu'il peut supprimer ; 20 échanges au plus par conversation. | M |
| EF-76 | Retour d'expérience : « utile » ou « pas utile » sur chaque réponse, avec commentaire facultatif. | M |
| EF-77 | Tableau de bord administrateur : nombre de questions, part des réponses jugées utiles, questions restées sans réponse (pour savoir quels documents ajouter), état de l'indexation. | S |
| EF-78 | Administration du module : choix du modèle de langage et du modèle d'indexation parmi ceux installés, consignes générales de l'assistant (ton, mentions à ajouter), activation par collection. | M |
| EF-79 | Raccourcis via les points d'extension du noyau : bloc « Poser une question » sur l'accueil, lien « Demander à l'assistant » dans une recherche sans résultat. | S |
| EF-80 | Mention permanente : « Réponse générée par une IA à partir de documents internes ; vérifier dans le document cité avant toute décision. » Aucune réponse n'a valeur d'avis juridique. | M |

**Exigences de qualité**

- EQ-01 : un jeu de référence de 50 questions réelles (procédures, congés, marchés publics, déplacements…) est rédigé et validé par la DSSI avec les directions concernées, chacune avec sa réponse attendue et son document source.
- EQ-02 : seuil de réception : au moins 85 % de réponses correctes et correctement sourcées sur ce jeu (seuil à confirmer) ; aucune réponse ne cite un document absent de la base.
- EQ-03 : aucun passage d'un document interdit n'apparaît dans les tests de droits (EF-74), quel que soit le rôle testé.
- EQ-04 : hors de son domaine (météo, conseil personnel), l'assistant le dit et rappelle son rôle.
- EQ-05 : les modèles sont interchangeables : le module passe par deux interfaces, `LlmProvider` et `EmbeddingProvider`. Changer de modèle ne demande aucune modification de code. Aucun fournisseur distant n'est installé ; en activer un exigerait une décision écrite de la DSSI.

**Dimensionnement.** Hypothèse de départ : 5 à 10 agents interrogent l'assistant en même temps. Le serveur d'inférence peut tourner sur processeur seul avec un petit modèle (réponses plus lentes) ou sur carte graphique (réponses rapides, coût plus élevé). Le choix se fait par un essai sur des documents réels au début de la phase 7 (section 12).

## 6. Responsive et accessibilité

L'application doit être aussi utilisable sur téléphone que sur ordinateur, et accessible aux agents en situation de handicap. Les cibles : conformité WCAG 2.1 niveau AA, en suivant les critères du RGAA.

**Comportement selon la largeur d'écran**

| Largeur | Navigation | Contenu |
| --- | --- | --- |
| 1280 px et plus | Onglets en briques dans la barre verte | Mise en page complète de la maquette, marges de 32 px |
| Moins de 1280 px | Les onglets disparaissent ; un bouton « menu » (48 px) ouvre une liste verticale : les cinq pages, Administration, puis « MODULES COMPLÉMENTAIRES » | Marges de 16 px ; les colonnes passent l'une sous l'autre |
| 390 px (téléphone) | Idem | Cartes sur une colonne ; le tableau de fichiers défile horizontalement dans son cadre |

Le menu mobile met la page courante en surbrillance (fond blanc), se ferme par le même bouton ou la touche Échap, et chaque ligne mesure au moins 48 px de haut. Les six pages ont une planche mobile de 390 px dans la maquette.

**Exigences d'accessibilité**

- EA-01 : toute fonction est utilisable au clavier seul ; l'ordre de tabulation suit l'ordre visuel ; le focus est toujours visible (contour de 3 px, contraste suffisant).
- EA-02 : un lien « Aller au contenu » est le premier élément focalisable de chaque page.
- EA-03 : structure sémantique : une seule balise `h1` par page, titres hiérarchisés, repères `header`, `nav` (avec `aria-label`), `main`, `footer`.
- EA-04 : contraste d'au moins 4,5:1 pour le texte courant et 3:1 pour le grand texte et les contours de composants. Le texte `#E3EFE8` sur `#136B47` et le texte blanc sur `#0E5A3A` sont à vérifier et ajuster si besoin.
- EA-05 : cibles tactiles d'au moins 44 × 44 px.
- EA-06 : le sens n'est jamais porté par la seule couleur (les statuts ont aussi un texte).
- EA-07 : formulaires avec étiquettes visibles, erreurs annoncées (`aria-live`) et indiquées en texte.
- EA-08 : le texte reste lisible et sans perte de contenu avec un zoom de 200 % ; respect de la préférence « réduire les animations ».
- EA-09 : images avec texte alternatif ; icônes décoratives masquées aux lecteurs d'écran.
- EA-10 : langue de la page déclarée (`lang="fr"`).

Les tests automatisés axe-core passent sans erreur sur les six pages, à 1440 px et à 390 px ; ils sont complétés par un essai manuel au clavier et avec un lecteur d'écran (NVDA).

## 7. Modèle de données

Le modèle tient en une vingtaine de tables PostgreSQL. Claude Code en déduit le schéma Prisma et les migrations ; les noms ci-dessous sont en français pour le métier, et peuvent être anglicisés dans le code si le choix est appliqué partout.

| Entité | Champs principaux | Relations |
| --- | --- | --- |
| `directions` | id, code, nom | regroupe des utilisateurs et des espaces |
| `utilisateurs` | id, matricule, prénom, nom, courriel, mot de passe (haché), actif, doit changer son mot de passe, dernière connexion | appartient à une direction ; a des rôles |
| `roles`, `utilisateurs_roles` | code (`agent`, `contributeur`, `editeur`, `admin`), nom | table d'association |
| `modules` | code, nom, version, rangée (`principale` ou `complementaire`), ordre, actif, rôles destinataires | lu au démarrage depuis les manifestes |
| `categories` | id, type (`actualite`, `outil`, `application`), nom, ordre | utilisée par les trois modules concernés |
| `publications` | id, titre, corps, catégorie, auteur, état, épinglée, numéro et année (notes de service), publiée le, expire le, motif de refus | pièces jointes = fichiers |
| `espaces` | id, nom, direction (vide pour l'espace commun) | contient dossiers et fichiers |
| `dossiers` | id, espace, parent, nom | arborescence |
| `fichiers` | id, espace, dossier, nom, type MIME, taille, SHA-256, propriétaire, niveau d'accès, statut d'analyse, numéro de version, supprimé le | `acces_fichier` liste directions ou agents pour le niveau Restreint |
| `outils` | id, nom, abréviation, catégorie, description, plateformes, mis en avant, actif | a des `versions_outil` |
| `versions_outil` | id, outil, version, fichier, taille, SHA-256, publiée le | une version par fichier fourni |
| `demandes_outil` | id, demandeur, intitulé, justification, statut, réponse | suivi des demandes d'ajout |
| `applications` | id, nom, abréviation, domaine, description, service responsable, adresse d'accès, adresse du guide, statut, ordre, visible | domaine = catégorie |
| `evenements` | id, titre, date, heure, lieu | alimente l'agenda de l'accueil |
| `notifications` | id, utilisateur, type, contenu, lien, lue, créée le | une ligne par destinataire |
| `journal_audit` | id, date, utilisateur, action, objet, adresse IP, détails | écriture seule |
| `parametres` | clé, valeur | nom du ministère, durée de session, taille maximale, types autorisés |
| `compteurs_usage` | objet, type, date, nombre | téléchargements d'outils, clics sur les applications |

**Règles communes**

- Identifiants UUID ; chaque table porte `cree_le` et `modifie_le`.
- Les fichiers supprimés sont marqués (`supprime_le`) et purgés après 30 jours.
- Le compte applicatif de la base n'a pas le droit de modifier ni supprimer dans `journal_audit`.
- Les index couvrent les recherches fréquentes : publications par date et catégorie, fichiers par espace et nom, vecteur de recherche plein texte (configuration `french`) sur titres et descriptions.

**Tables du module Assistant** (préfixe `assistant_`)

- `assistant_collections` : id, nom, description, actif.
- `assistant_documents` : id, collection, fichier source, titre, version, statut d'indexation, indexé le.
- `assistant_passages` : id, document, page, texte, vecteur (type `vector` de pgvector). Le niveau d'accès est lu sur le fichier source au moment de la question : un changement de droits est pris en compte immédiatement.
- `assistant_conversations` et `assistant_messages` : conversation, auteur du message (agent ou assistant), texte, passages cités, durée de génération.
- `assistant_retours` : message, utile ou non, commentaire.

## 8. Sécurité

L'intranet héberge des documents internes et distribue des logiciels installés sur les postes : une faille ici touche tout le ministère. Les exigences suivantes sont obligatoires, et chacune est vérifiée par un test.

| Id | Exigence |
| --- | --- |
| ES-01 | Mots de passe hachés avec argon2id ; longueur minimale 12 caractères ; blocage temporaire du compte après 5 échecs en 15 minutes. |
| ES-02 | Sessions par cookie `HttpOnly`, `Secure`, `SameSite=Lax` ; protection CSRF sur toute requête modifiant des données ; régénération de l'identifiant de session à la connexion. |
| ES-03 | Autorisation vérifiée côté serveur pour chaque route et chaque fichier, par garde NestJS ; l'interface masque seulement ce que le serveur refuse. Un test démontre qu'un agent ne peut pas lire un fichier d'une autre direction en devinant son adresse. |
| ES-04 | Toute entrée est validée par un schéma (types, longueurs, formats). Requêtes SQL paramétrées via Prisma, jamais assemblées à la main. Le texte riche des actualités est assaini avant enregistrement et avant affichage. |
| ES-05 | Fichiers déposés : liste blanche d'extensions, contrôle du type réel, nom de stockage aléatoire (jamais le nom d'origine), analyse ClamAV avant mise à disposition, téléchargement avec `Content-Disposition: attachment` et `X-Content-Type-Options: nosniff`. |
| ES-06 | Catalogue d'outils : l'empreinte SHA-256 est calculée par le serveur à l'ajout, jamais saisie à la main ; seul un administrateur peut ajouter un binaire. |
| ES-07 | En-têtes HTTP de sécurité : `Content-Security-Policy` stricte (aucune ressource externe), `Strict-Transport-Security`, `X-Frame-Options: DENY`, `Referrer-Policy`. |
| ES-08 | Limitation du nombre de requêtes par IP et par compte sur la connexion et les dépôts. |
| ES-09 | Journal d'audit des événements sensibles (voir EF-06), conservé au moins 12 mois. Les mots de passe et jetons n'apparaissent jamais dans les journaux. |
| ES-10 | Secrets (clé de session, mot de passe de la base) fournis par variables d'environnement ou fichiers de secrets Docker, jamais dans le dépôt. |
| ES-11 | Dépendances : audit automatique (`npm audit`) dans le pipeline ; versions figées par fichier de verrouillage ; image Docker de base minimale. |
| ES-12 | Conteneurs sans droits root ; seul Nginx est exposé ; la base et ClamAV n'écoutent que sur le réseau interne de Docker. |

Avant la mise en production, la DSSI fait réaliser un test d'intrusion ou un audit de configuration ; les corrections du rapport sont une condition de la recette (section 11).

**Exigences complémentaires pour l'Assistant IA**

- ES-13 : le filtrage par droits s'applique à la recherche des passages, avant toute génération : le modèle ne reçoit jamais un passage interdit à l'agent.
- ES-14 : le contenu des documents et les questions sont traités comme des données, jamais comme des consignes (protection contre l'injection de consignes). Le modèle n'a accès à aucun outil, ni à Internet, ni à la base de données ; ses réponses sont assainies avant affichage.
- ES-15 : le serveur d'inférence et l'index ne sont joignables que sur le réseau interne de Docker.
- ES-16 : les questions et réponses ne sont visibles que de l'agent qui les a posées ; l'administrateur n'a que des statistiques et les questions sans réponse, sans identité. Durée de conservation : 6 mois (hypothèse à confirmer).
- ES-17 : limitation du nombre de questions par agent et par minute ; interruption d'une génération trop longue.

## 9. Exigences non fonctionnelles

Les chiffres de charge sont des hypothèses de départ, à confirmer par la DSSI (section 12).

| Id | Domaine | Exigence |
| --- | --- | --- |
| ENF-01 | Charge | 500 comptes, 100 connexions simultanées, sans dégradation. |
| ENF-02 | Performance | Page affichée en moins de 2 s sur le réseau interne ; réponse de l'API en moins de 300 ms pour 95 % des requêtes hors téléchargement ; recherche en moins de 1 s. |
| ENF-03 | Disponibilité | 99 % pendant les heures ouvrées ; redémarrage automatique des conteneurs ; point de contrôle `GET /api/health`. |
| ENF-04 | Sauvegarde | Sauvegarde quotidienne de la base et des fichiers, conservée 30 jours, copiée sur un second support. Une restauration complète est testée avant la mise en production, puis chaque trimestre. |
| ENF-05 | Hébergement | Serveur du ministère (Linux, Docker). Aucun service ni ressource externe : polices, scripts et icônes sont embarqués. |
| ENF-06 | Navigateurs | Dernières versions de Chrome, Edge et Firefox sur Windows 10 ou plus ; Chrome sur Android ; Safari sur iPhone. |
| ENF-07 | Langue et formats | Interface en français ; dates `jj/mm/aaaa`, fuseau Africa/Dakar ; textes isolés dans des fichiers de traduction pour ajouter une langue (le wolof, par exemple) plus tard. |
| ENF-08 | Journalisation technique | Journaux structurés (JSON) de l'API et de Nginx, rotation hebdomadaire, sans donnée personnelle superflue. |
| ENF-09 | Maintenabilité | Code typé (TypeScript strict), couverture de tests d'au moins 70 % sur le noyau, formatage automatique, documentation de chaque module dans son dossier. |
| ENF-10 | Reprise | Un nouvel administrateur peut installer l'application sur un serveur vierge en suivant `deploy/README.md`, en moins d'une heure. |

**Assistant IA**

- ENF-11 : 10 questions simultanées sans échec ; premier mot affiché en moins de 5 s et réponse complète en moins de 30 s sur le matériel retenu (valeurs de départ à confirmer).
- ENF-12 : le module est isolé : si le serveur d'inférence est arrêté, seul l'Assistant est indisponible, avec un message clair ; le reste de l'intranet fonctionne.

## 10. Plan de réalisation avec Claude Code

Le développement se fait en huit phases courtes. Chaque phase livre une version qui démarre et passe ses tests ; la suivante ne commence qu'après validation par la DSSI.

| Phase | Contenu | Exigences | Critère d'acceptation |
| --- | --- | --- | --- |
| 0. Fondations | Dépôt, Docker Compose, intégration continue, jetons de design, polices embarquées, `CLAUDE.md`, copie de la maquette | ENF-05, ENF-09 | `docker compose up` affiche le gabarit vide avec les onglets en briques, identique à la maquette. |
| 1. Noyau | Authentification, utilisateurs, rôles, direction, menu dynamique, mécanisme de modules (manifeste, générateur `new:module`, contrôle des dépendances, test d'ablation), journal d'audit, gabarit responsive | EF-01 à EF-03, EF-06, EF-07, EF-60 à EF-63, EM-01 à EM-07, ES-01 à ES-03 | Un administrateur crée un agent, qui se connecte et voit uniquement les onglets de ses droits ; un module d'exemple généré par `new:module` apparaît dans le menu sans modifier le noyau, et disparaît quand on le désactive. |
| 2. Accueil et actualités | Module Actualités avec circuit de validation, page d'accueil, notifications | EF-05, EF-10 à EF-14, EF-20 à EF-25 | Un éditeur publie une annonce, elle apparaît à l'accueil des agents, avec notification. |
| 3. Partage de données | Espaces, dépôt, droits par fichier, analyse antivirus, corbeille | EF-30 à EF-37, ES-03, ES-05 | Un fichier infecté de test est mis en quarantaine ; un agent n'ouvre pas un fichier d'une autre direction. |
| 4. Outils et applications | Catalogue d'outils avec empreintes, fiches d'applications DSSI | EF-40 à EF-45, EF-50 à EF-55, ES-06 | Un outil est ajouté, téléchargé et son empreinte vérifiée avec `certutil` ; une application est créée et son lien s'ouvre. |
| 5. Recherche et administration | Recherche globale, paramètres, import CSV, export du journal, schéma d'architecture | EF-04, EF-62, EF-64 à EF-66 | La recherche ne renvoie jamais un contenu interdit à l'utilisateur. |
| 6. Finition et mise en service | Module d'essai Annuaire, accessibilité, durcissement, sauvegardes, documentation, recette | EA-01 à EA-10, ES-07 à ES-12, ENF-01 à ENF-10 | Recette de la section 11 signée par la DSSI. |
| 7. Assistant documentaire (IA) | Essai de modèles sur des documents réels, base de connaissance et indexation, conversation avec sources, droits, retours, administration du module, évaluation | EF-70 à EF-80, EQ-01 à EQ-05, ES-13 à ES-17, ENF-11, ENF-12 | Le jeu de 50 questions atteint le seuil fixé ; aucun test de droits ne fait fuir un document interdit ; l'arrêt du serveur d'IA n'affecte pas le reste de l'intranet. |

**Consignes de travail pour Claude Code**

1. Lire ce cahier des charges en entier, puis les fichiers de `docs/maquette/`, avant d'écrire du code.
2. Travailler phase par phase, sur une branche par phase, avec des commits courts et une description claire de chaque changement.
3. Écrire les tests en même temps que la fonction ; ne jamais désactiver un test pour le faire passer.
4. Ne rien inventer : si une exigence est ambiguë ou une information manque (section 12), poser la question à la DSSI plutôt que de décider seul.
5. Aucune ressource externe au runtime : pas de CDN, pas de service tiers, pas de télémétrie.
6. Couleurs, polices et logo uniquement via les jetons de design ; aucune valeur de couleur écrite en dur dans un composant.
7. Un module n'importe jamais un autre module ; il passe par le noyau.
8. En fin de phase : lancer toute la suite de tests, mettre à jour la documentation, indiquer ce qui reste à faire.

**Contenu proposé pour `CLAUDE.md`** (à la racine du dépôt, lu par Claude Code à chaque session)

```markdown
# Intranet du ministère — consignes pour Claude Code

Référence : docs/cahier-des-charges.md (exigences EF, ES, EA, ENF) et docs/maquette/.
Pile : TypeScript partout ; apps/api (NestJS, Prisma, PostgreSQL), apps/web (React, Vite).

## Commandes
- Installer : npm install
- Démarrer en développement : docker compose -f deploy/docker-compose.dev.yml up
- Tests : npm test ; bout en bout : npm run test:e2e ; accessibilité : npm run test:a11y
- Qualité : npm run lint && npm run typecheck

## Règles
- Interface en français ; code et noms techniques en anglais.
- Couleurs, polices, logo : packages/design-tokens uniquement.
- Un module = un dossier + un manifeste ; il dépend du noyau, jamais d'un autre module.
- Droits vérifiés côté serveur, toujours. Journal d'audit pour toute action sensible.
- Aucune ressource externe au runtime (CDN, polices distantes, télémétrie).
- Ne pas inventer une exigence : en cas de doute, poser la question.
- Fin de phase : tests verts, documentation à jour, liste du reste à faire.
```

## 11. Tests, recette et déploiement

Une phase n'est terminée que si ses tests passent et si ses critères d'acceptation (section 10) sont démontrés.

**Stratégie de tests**

| Niveau | Outil | Ce qu'il couvre |
| --- | --- | --- |
| Unitaire | Vitest | Règles métier : droits d'accès, circuit de validation, calcul des empreintes, décalage des onglets. |
| Intégration API | Vitest + base PostgreSQL de test | Chaque route, avec chaque rôle : accès autorisé et refusé. |
| Bout en bout | Playwright | Parcours clés : connexion, publication d'une actualité, dépôt puis téléchargement d'un fichier, téléchargement d'un outil, activation d'un module. |
| Accessibilité | axe-core dans Playwright | Six pages à 1440 px et 390 px, sans erreur. |
| Visuel | Captures Playwright comparées à la maquette | Gabarit, onglets en briques, cartes, tableau. |
| Sécurité | Tests ciblés + audit des dépendances | Exigences ES-01 à ES-12. |
| Modularité | dependency-cruiser + test d'ablation | Aucune dépendance interdite entre noyau et modules ; l'application démarre avec n'importe quel module retiré (EM-01 à EM-07). |
| Assistant IA | Jeu de référence de 50 questions + tests de droits | Exactitude et citation des sources, refus quand rien n'est trouvé, aucune fuite entre rôles (EQ-01 à EQ-05, EF-74). |

**Recette par la DSSI**

1. Installation sur un serveur de préproduction à partir de `deploy/README.md`.
2. Déroulement de la liste des exigences EF (M) avec un compte de chaque rôle ; chaque ligne est marquée conforme ou non.
3. Essai sur téléphone réel (Android) et sur ordinateur du ministère.
4. Test d'intrusion ou audit de configuration, puis correction des anomalies critiques et élevées.
5. Test de restauration de la sauvegarde.
6. Validation écrite par le responsable de la DSSI.

**Déploiement**

- Environnements : développement (poste du développeur), préproduction, production ; même `docker-compose.yml`, seules les variables changent.
- Mise en production par étapes : groupe pilote (DSSI et quelques directions), puis ouverture à tous les agents.
- Migration de base exécutée automatiquement et réversible ; sauvegarde obligatoire avant chaque mise à jour.
- Livraison d'un guide administrateur (installation, sauvegarde, mise à jour, ajout d'un module) et d'un guide de l'agent (une page).

## 12. Points à valider et risques

Ces hypothèses ont été retenues pour pouvoir rédiger le cahier des charges ; la DSSI doit les confirmer ou les corriger avant la phase 0.

**Points à valider**

- [ ] Nombre réel d'agents et de connexions simultanées (hypothèse : 500 comptes, 100 simultanées).
- [ ] Authentification : comptes locaux en version 1, ou raccordement immédiat à l'annuaire du ministère (Active Directory / LDAP) ?
- [ ] Serveur disponible : système, processeur, mémoire, espace disque, et volume attendu de fichiers.
- [ ] Nom de domaine interne et certificat TLS (ex. `intranet.infra.gouv.sn`).
- [ ] Liste des directions et des espaces documentaires à créer au départ.
- [ ] Fichier du logo officiel et couleurs institutionnelles à appliquer (les couleurs actuelles sont provisoires).
- [ ] Module complémentaire « Foire aux questions » : remplacé par l'Assistant documentaire (il avait été ajouté pour équilibrer les deux rangées d'onglets) ; à confirmer.
- [ ] Qui valide les actualités (éditeurs) et qui désigne les contributeurs de chaque direction ?
- [ ] Durée légale de conservation des documents et du journal d'audit.
- [ ] Outil de gestion de code utilisé par la DSSI (GitLab interne, GitHub, autre) pour l'intégration continue.
- [ ] Liste des applications DSSI réelles pour la page Applications (les six fiches de la maquette sont des exemples).

**Points à valider pour l'Assistant IA**

- [ ] Matériel pour le modèle de langage (processeur seul ou carte graphique), dans l'enveloppe de budget envisagée pour le projet d'assistant (5 millions FCFA).
- [ ] Choix du modèle de langage et du modèle d'indexation (open source, hébergés sur place), après essai sur un échantillon de documents du ministère.
- [ ] Corpus de départ : liste des textes, procédures et circulaires à indexer, et responsable de leur mise à jour dans chaque collection.
- [ ] Durée de conservation des questions posées (hypothèse : 6 mois) et visibilité pour l'administrateur (statistiques sans identité).
- [ ] Seuil de réception du jeu de 50 questions (hypothèse : 85 %) et personnes qui rédigent et valident ces questions.

**Risques**

| Risque | Effet | Parade |
| --- | --- | --- |
| Exigences incomplètes ou changeantes | Dérive du périmètre, retards | Phases courtes avec validation ; modifications nouvelles traitées comme demandes classées M ou S. |
| Fichier malveillant déposé ou outil piégé | Compromission des postes | Analyse antivirus, ajout d'outils réservé aux administrateurs, empreintes SHA-256, journal d'audit. |
| Fuite d'un document entre directions | Atteinte à la confidentialité | Droits vérifiés côté serveur, tests par rôle, audit avant mise en service. |
| Perte de données | Perte des documents | Sauvegarde quotidienne, copie sur second support, test de restauration. |
| Code produit non compris par l'équipe | Dépendance, maintenance difficile | Une seule langue (TypeScript), documentation par module, revue de code par la DSSI à chaque fin de phase. |
| Faible adoption par les agents | Intranet peu utilisé | Groupe pilote, contenus dès le premier jour, annonce officielle de la direction. |
| Serveur sous-dimensionné | Lenteurs | Mesure de charge en phase 6 avant l'ouverture à tous. |
| Réponses fausses ou inventées par l'assistant | Un agent agit sur une information erronée | Réponses limitées aux documents, sources citées, refus quand rien n'est trouvé, mention d'avertissement, jeu de questions de référence. |
| Matériel insuffisant pour le modèle de langage | Réponses trop lentes, assistant délaissé | Essai sur matériel réel au début de la phase 7, petit modèle sur processeur en repli, module isolé du reste de l'intranet. |
| Documents périmés dans la base de connaissance | Réponses fondées sur un texte abrogé | Version et date affichées avec chaque source, responsable désigné par collection, retrait d'un document aussitôt abrogé. |
| Couplage progressif entre modules | La modularité se perd au fil des ajouts | Contrôle automatique des imports et test d'ablation dans l'intégration continue (EM-01, EM-03). |
