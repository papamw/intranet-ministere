# Grille de recette (section 11, étape 2)

Générée à partir des exigences EF de priorité M du cahier des charges (43 lignes). Pour chaque ligne, la DSSI
déroule la fonction avec **un compte de chaque rôle concerné** (visiteur, agent, contributeur, éditeur, administrateur)
et marque le résultat. Les colonnes de rôles sont à cocher ; « Conforme » vaut « oui » ou « non » avec une remarque.

Recette sur : ☐ préproduction ☐ téléphone Android ☐ ordinateur du ministère. Date : ____ Testeur : ____

| Exigence | Énoncé | Visiteur | Agent | Contrib. | Éditeur | Admin | Conforme | Remarque |
| -------- | ------ | :------: | :---: | :------: | :-----: | :---: | :------: | -------- |
| EF-01 | Connexion par identifiant et mot de passe ; déconnexion ; session expirant après 30 minutes d'inactivité. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-02 | Premier accès : l'agent change son mot de passe provisoire. Mot de passe oublié : réinitialisation par l'administrateur. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-03 | Menu généré par `GET /api/menu` selon modules activés et droits (voir section 4). Un module désactivé disparaît du menu et ses routes répondent 404. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-04 | Recherche globale (barre du haut) dans les actualités, documents, outils et applications, limitée aux contenus que l'utilisateur a le droit de voir. Résultats groupés par type. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-05 | Cloche de notifications : compteur de non-lus, liste, marquage lu. Évènements : nouvelle annonce, document déposé dans mon espace, actualité soumise à validation (pour les éditeurs). | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-06 | Journal d'audit : connexions, échecs, dépôts, téléchargements, suppressions, changements de rôle, activation de module. Consultable par l'administrateur, non modifiable. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-07 | Profil de l'utilisateur affiché en haut (« Prénom NOM », direction) et menu de déconnexion. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-10 | Salutation personnalisée (« Bonjour, Prénom ») et annonce épinglée en tête (note de service ou message prioritaire choisi par un éditeur). | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-11 | Bloc « Accès rapides » : raccourcis vers les pages et modules actifs, ordre configurable par l'administrateur. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-12 | Blocs « Actualités récentes » (5 dernières publiées) et « Documents récents » (5 derniers accessibles à l'agent). | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-14 | Les blocs de l'accueil dépendent des modules actifs : un module désactivé retire son bloc. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-20 | Liste des publications, plus récentes d'abord, avec filtres par catégorie : Toutes, Notes de service, Ressources humaines, Informatique, Événements, Marchés et achats. Les catégories sont gérées par l'administrateur. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-21 | Page de lecture d'une publication : titre, catégorie, date, auteur, corps de texte mis en forme, pièces jointes. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-22 | Bouton « Publier une actualité » (éditeurs) : éditeur de texte riche, catégorie, image facultative, pièces jointes, épinglage, date de publication différée. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-23 | Circuit de validation : un contributeur ou un éditeur « soumet pour validation » ; un éditeur différent publie ou refuse avec motif. États : brouillon, soumise, publiée, refusée, archivée. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-30 | Espaces documentaires : un par direction (Cabinet et Secrétariat général, Direction des routes, Direction des transports, Direction de l'aviation civile, DSSI) et un espace commun du ministère. Liste modifiable par l'administrateur. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-31 | Filtres par type : Tous les fichiers, Documents, Tableurs, Présentations, Données brutes. Tableau : type, nom, taille, propriétaire, date, accès ; tri par colonne ; pagination de 25 lignes. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-32 | Dépôt de fichiers par glisser-déposer ou sélecteur ; taille maximale 100 Mo par fichier (réglable) ; types autorisés selon une liste blanche définie par l'administrateur. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-33 | Chaque fichier a un niveau d'accès : Ministère, Direction ou Restreint (liste nommée). Les droits sont vérifiés à chaque lecture et chaque téléchargement, pas seulement dans l'interface. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-34 | Un fichier n'est disponible qu'après réussite de l'analyse antivirus ; sinon il est mis en quarantaine et le déposant est averti. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-37 | Bouton « Parcourir mes fichiers » : vue des fichiers que j'ai déposés. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-40 | Catalogue d'outils en cartes : pictogramme (abréviation), nom, catégorie, description, plateformes, version, taille. Filtres : Tous, Bureautique, Sécurité, Réseau, Développement, Pilotes. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-41 | Bouton « Télécharger » : sert le fichier, compte le téléchargement, inscrit l'action au journal. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-42 | Lien « Empreinte SHA-256 » : affiche l'empreinte calculée à l'ajout de l'outil, avec la commande de vérification pour Windows (`certutil`) et Linux (`sha256sum`). | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-44 | Administration d'un outil (administrateur) : ajout, nouvelle version, retrait, catégorie, plateformes ; chaque version conservée avec son empreinte, la dernière affichée par défaut. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-50 | Fiches d'applications en cartes : pictogramme, nom, domaine, description, service responsable, adresse d'accès. Filtres par domaine (Administration, Suivi et pilotage, Ressources humaines, Support), gérés par l'administrateur. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-51 | Bouton « Accéder à l'application » : ouvre l'adresse dans un nouvel onglet ; le clic est compté. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-52 | Lien « Guide d'utilisation » : ouvre un document lié (fichier de l'espace DSSI ou adresse externe). | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-54 | Administration des fiches (administrateur) : création, modification, ordre d'affichage, masquage. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-60 | Liste des modules installés avec nom, version, description, rôles destinataires et interrupteur d'activation. L'activation prend effet sans redémarrage. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-61 | Les modules du noyau (Accueil, Administration) ne peuvent pas être désactivés. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-62 | Gestion des utilisateurs : création, désactivation, direction, rôles, mot de passe provisoire ; import CSV. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-63 | Gestion des rôles et de leurs droits, avec les quatre rôles de la section 2. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-64 | Consultation et export CSV du journal d'audit, filtres par date, utilisateur, action. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-70 | Page « Assistant » (`/assistant`), onglet de la rangée du haut : zone de conversation, champ de saisie, exemples de questions, bouton « Nouvelle conversation ». | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-71 | Base de connaissance organisée en collections (par exemple Textes réglementaires, Procédures internes, Circulaires et notes de service, Guides de l'agent), alimentées par des documents de l'espace Partage de données ou déposés directement par un documentaliste. Formats : PDF, DOCX, TXT, HTML. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-72 | Indexation automatique à l'ajout ou à la mise à jour d'un document ; statut visible (en attente, indexé, en erreur) ; réindexation à la demande. Les PDF scannés passent par la reconnaissance de caractères (OCR). | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-73 | Chaque réponse cite ses sources : titre du document, version ou date, page, lien qui ouvre le document. Sans source suffisante, l'assistant répond « Je n'ai pas trouvé la réponse dans les documents du ministère » et propose la recherche ou le service concerné. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-74 | Droits respectés : l'assistant ne retrouve et ne cite que les passages des documents que l'agent a le droit de lire (niveau Ministère, Direction ou Restreint). | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-75 | Conversation : les questions de suivi sont comprises dans leur contexte ; historique privé de chaque agent, qu'il peut supprimer ; 20 échanges au plus par conversation. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-76 | Retour d'expérience : « utile » ou « pas utile » sur chaque réponse, avec commentaire facultatif. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-78 | Administration du module : choix du modèle de langage et du modèle d'indexation parmi ceux installés, consignes générales de l'assistant (ton, mentions à ajouter), activation par collection. | ☐ | ☐ | ☐ | ☐ | ☐ | | |
| EF-80 | Mention permanente : « Réponse générée par une IA à partir de documents internes ; vérifier dans le document cité avant toute décision. » Aucune réponse n'a valeur d'avis juridique. | ☐ | ☐ | ☐ | ☐ | ☐ | | |

## Autres contrôles de la recette

| Contrôle | Résultat | Remarque |
| -------- | :------: | -------- |
| Installation depuis `deploy/README.md` sur serveur vierge, en moins d'une heure (ENF-10) | | |
| Restauration d'une sauvegarde (`docs/operations.md`) (ENF-04) | | |
| Navigation au clavier seul et lecteur d'écran NVDA sur toutes les pages (`docs/accessibilite.md`) | | |
| Essai sur téléphone Android réel (Chrome) et iPhone (Safari) (ENF-06) | | |
| Charge : 100 connexions simultanées (ENF-01, ENF-02) | | |
| Audit de configuration ou test d'intrusion ; anomalies critiques et élevées corrigées | | |
| Signature du responsable de la DSSI | | |
