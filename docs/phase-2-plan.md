# Phase 2 — Accueil, actualités et notifications : plan

Exigences visées (section 10) : EF-05, EF-10 à EF-14, EF-20 à EF-25.
Critère d'acceptation : _un éditeur publie une annonce, elle apparaît à l'accueil des agents, avec notification._

**Statut : réalisée** — voir le bilan `docs/phase-2.md`.

## Ce que la phase 2 apporte au noyau

Trois mécanismes du cahier des charges (section 3, « Contrat d'un module ») sont utilisés pour la première fois :

| Mécanisme | Réalisation |
| --------- | ----------- |
| **Bus d'événements** (« jamais d'appel direct vers un autre module ») | `EventBus` du noyau ; Actualités publie `news.published` et `news.submitted`, le noyau en tire des notifications sans que les deux se connaissent |
| **File de tâches durable** (AD-05) | la diffusion d'une annonce à tous les agents (une ligne de notification par destinataire) passe par la file `jobs`, pas par la requête de publication |
| **Blocs d'accueil** (EF-14) | un module déclare un bloc dans son manifeste ; la page d'accueil l'affiche tant que le module est actif. Côté API : `GET /api/home` assemble les blocs ; côté interface : `src/modules/<id>/home-block.tsx`, chargé à la demande |

Le manifeste gagne deux champs (version mineure du contrat du noyau, 1.1.0) : `homeBlocks` et `notificationTypes`.

## Données

| Table | Où | Contenu |
| ----- | -- | ------- |
| `categories` | noyau | type (`news`, `tool`, `application`), nom, ordre ; gérées par l'administrateur (EF-20). Catégories d'actualités par défaut : Notes de service, Ressources humaines, Informatique, Événements, Marchés et achats |
| `news_posts` | module Actualités | titre, corps (HTML assaini), catégorie, auteur, état (`draft`, `submitted`, `published`, `rejected`, `archived`), épinglée, publiée le, expire le, motif de refus, numéro et année (notes de service) |
| `notifications` | noyau | une ligne par destinataire : type, contenu, lien, lue, créée le |
| `news_events` (agenda) | module Actualités | titre, date, heure, lieu — seulement si l'agenda (EF-13) est retenu |

## Étapes

1. **Noyau : notifications et bus** — `EventBus`, `NotificationService` (créer, lister, compteur de non-lus, marquer lu), routes `GET/POST /api/notifications`, type d'extension `notificationTypes`, consommateur de la file `jobs` (premier exécuteur).
2. **Module Actualités, API** — catégories, liste (plus récentes d'abord, filtre par catégorie), lecture, brouillon, soumission, publication ou refus avec motif, archivage, épinglage, publication différée ; texte assaini avant enregistrement et avant affichage (ES-04). Droits : `news.read`, `news.submit`, `news.publish`.
3. **Accueil, API** — `GET /api/home` : salutation, annonce épinglée (EF-10), accès rapides issus du menu avec ordre configurable (EF-11), actualités récentes (EF-12), agenda si retenu ; chaque bloc disparaît avec son module (EF-14).
4. **Interface** — liste et lecture des actualités, éditeur de texte riche, écran de validation pour les éditeurs, page d'accueil de la maquette, cloche de notifications avec compteur et liste (EF-05).
5. **Tests** — droits par rôle, règles du circuit de validation, assainissement (charges XSS), diffusion des notifications, désactivation du module Actualités (bloc d'accueil retiré, EM-02), e2e, axe-core, parcours réel sur Docker (le critère d'acceptation).
6. **Documentation et bilan** — `docs/phase-2.md`, README du module, reste à faire.

## Points qui dépendent d'une autre phase

- **Pièces jointes et image d'une actualité** (EF-21, EF-22) : elles reposent sur les fichiers, l'analyse antivirus et leurs droits (phase 3, ES-05). Les ajouter avant reviendrait à stocker des fichiers non analysés.
- **« Document déposé dans mon espace »** (EF-05) et **bloc « Documents récents »** (EF-12) : ils arrivent avec le module Partage de données (phase 3). Le mécanisme de blocs et de notifications de la phase 2 les accueillera sans modification du noyau.

## Décisions prises

| Question | Décision |
| -------- | -------- |
| Un éditeur publie-t-il sa propre actualité ? | **Non** : l'auteur soumet, un éditeur différent publie ou refuse avec motif (EF-23). Il faut donc au moins deux éditeurs ; un auteur ne peut ni publier ni refuser sa propre soumission, et le serveur le vérifie |
| Pièces jointes et image | **Phase 3**, avec l'espace de fichiers et l'antivirus (ES-05) |
| Éditeur de texte riche | **Sous-ensemble sûr** : titres, gras, italique, listes, liens, citations. Les autres balises sont retirées à l'assainissement (ES-04) |
| Points souhaitables | **Tous les trois** : agenda (EF-13), notes de service numérotées et versionnées (EF-24), archivage automatique (EF-25) |

Conséquences sur le plan :

- `news_events` (agenda) est retenue ; le bloc « Agenda » de l'accueil et sa saisie par les éditeurs sont réalisés.
- Notes de service : numéro par année attribué à la publication (compteur protégé contre les doublons en cas de publications simultanées), corps non modifiable après publication, correction = nouvelle version liée à la précédente et visible.
- Archivage automatique : tâche de fond récurrente sur la file `jobs`, qui passe à « archivée » les publications dont la date de fin est dépassée ; l'action est tracée au journal d'audit.
- Catégories d'actualités par défaut : celles du cahier des charges (Notes de service, Ressources humaines, Informatique, Événements, Marchés et achats), modifiables par l'administrateur.

## Démarrage

La phase 2 démarre après la validation des phases 0 et 1 (PR 1 et PR 2) : le code partira de `main` une fois la phase 1 fusionnée.

## Avancement et révisions

- **Étape 1 (noyau) faite** : file de tâches avec exécuteur, notifications (service et routes), manifeste et contrat du noyau 1.1.0. Voir `docs/jobs-notifications.md`.
- **Révision : pas d'`EventBus` en phase 2.** Les notifications sont émises explicitement par le module (`NotificationService`, noyau), et aucun module n'a encore besoin d'écouter les événements d'un autre. Un noyau qui écouterait `news.published` connaîtrait un module par son nom (EM-01). Le bus sera ajouté au premier vrai besoin entre deux modules, sous une version mineure du contrat.
- **Étape 2 (module Actualités, API) faite** : circuit de validation à quatre yeux, texte riche assaini, publication différée, archivage automatique, notes de service numérotées et versionnées, agenda, catégories, notifications. Voir `docs/news-api.md`.
- **Révision : références sans clé étrangère** entre les tables d'un module et celles du noyau (voir AD-03).
- **Étape 3 (accueil, API) faite** : `GET /api/home` (salutation, accès rapides configurables, blocs des modules actifs, isolation des pannes), `HomeBlockRegistry` dans le noyau. Voir `apps/api/src/modules/home/README.md`.
- **Étapes 4 et 5 faites** : interface (accueil, cloche, module Actualités avec éditeur riche), tests unitaires, e2e, accessibilité et parcours réel d'acceptation. Voir `docs/phase-2.md`.
- **Révision : actions d'accueil** fournies par les modules (bouton « Publier une actualité »), avec leur droit.
