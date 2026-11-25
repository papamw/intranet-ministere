# Support informatique, Réservation de salles, Formations — propositions de spécification

> **Statut : Support réalisé (v0.2.0, voir `docs/support.md`) avec les valeurs par défaut de cette proposition ; Salles réalisé (priorités M, voir `docs/rooms.md`) ; Formations : PROPOSITION, à valider par la DSSI.** Le cahier des charges (section 5, rangée du haut) ne spécifie pas ces
> trois modules : « leur spécification fera l'objet d'un cahier des charges séparé après la version 1 ». Ce document est
> ce cahier des charges, en version courte. **Aucun code n'est écrit tant qu'il n'est pas validé** (consigne : ne pas
> inventer une exigence). Les numéros d'exigence (SUP, SAL, FOR) sont provisoires.

Cadre commun, déjà fourni par le noyau (`docs/modules.md`) : un module = un dossier + un manifeste, il ne dépend que du
noyau. Authentification, rôles, notifications, journal d'audit, recherche, fichiers (analyse antivirus) et blocs
d'accueil sont réutilisés, jamais recopiés. Droits vérifiés côté serveur. Interface en français, jetons de design, aucune
ressource externe, accessibilité (EA) et mobile. Chaque module a son README (EM-07), son test d'ablation et ses tests.

---

## 1. Support informatique (`support`, route `/support`)

**Objectif.** Un agent adresse une demande d'assistance à la DSSI et suit son traitement ; la DSSI les traite avec un
historique.

| N°     | Exigence                                                                                                                                                       | Prio |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| SUP-01 | Un agent connecté crée une demande : titre, catégorie (poste de travail, messagerie, réseau, application, autre), description, urgence (normale, haute), pièces jointes (fichiers analysés, `core/files`). | M    |
| SUP-02 | Chaque demande reçoit un numéro par année (`S-2026-0042`), un statut : Nouvelle → En cours → En attente de l'agent → Résolue → Fermée.                           | M    |
| SUP-03 | « Mes demandes » : l'agent voit uniquement les siennes, filtre par statut, lit l'historique et répond (fil de messages).                                         | M    |
| SUP-04 | Les techniciens voient toutes les demandes (filtres statut, catégorie, urgence, assigné), s'en attribuent une, changent le statut, répondent, ajoutent une note interne invisible de l'agent. | M    |
| SUP-05 | Notifications (cloche) : à la création (techniciens), à chaque réponse ou changement de statut (demandeur).                                                    | M    |
| SUP-06 | Journal d'audit : création, attribution, changement de statut, clôture, accès par un technicien.                                                              | M    |
| SUP-07 | Bloc d'accueil « Mes demandes en cours » (nombre et dernière mise à jour).                                                                                     | S    |
| SUP-08 | Recherche globale : un agent retrouve ses demandes ; un technicien, toutes. Jamais celles d'autrui (même règle que les documents).                            | S    |
| SUP-09 | Statistiques simples pour l'administrateur : demandes par mois, par catégorie, délai moyen de résolution.                                                     | C    |

**Droits.** `support.create` et `support.read.own` (agent) ; `support.manage` (technicien : tout lire, attribuer, répondre,
note interne) ; l'administrateur a tout. Un nouveau rôle **« technicien »** est nécessaire (à confirmer, voir questions).

**Données.** `support_tickets`, `support_messages` (dont note interne), pièces jointes via `core/files`.

**Hors périmètre.** Messagerie électronique entrante/sortante, inventaire du parc, supervision, accord de niveau de
service automatisé.

**À trancher.** Rôle « technicien » nouveau ou réutilisé ? Catégories et urgences exactes ? Délai de clôture automatique
d'une demande résolue (ex. 7 jours) ? Notification par courriel en plus de la cloche (il n'y a pas de serveur de
messagerie dans le périmètre actuel) ?

---

## 2. Réservation de salles (`rooms`, route `/salles`)

**Objectif.** Consulter la disponibilité des salles de réunion et les réserver, sans double réservation.

| N°     | Exigence                                                                                                                                                      | Prio |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| SAL-01 | Catalogue des salles (nom, bâtiment/étage, capacité, équipements : vidéoprojecteur, visioconférence…), géré par l'administrateur ou un gestionnaire.            | M    |
| SAL-02 | Calendrier de disponibilité par salle et par jour/semaine ; créneaux de 30 minutes dans les heures d'ouverture (paramètre).                                  | M    |
| SAL-03 | Un agent connecté réserve un créneau libre : objet, début, fin, nombre de participants (≤ capacité). Le serveur refuse tout chevauchement (contrôle en base).   | M    |
| SAL-04 | Un agent modifie ou annule **ses** réservations ; un gestionnaire peut annuler toute réservation, avec un motif notifié au demandeur.                         | M    |
| SAL-05 | Réservations récurrentes (hebdomadaire) avec contrôle de chaque occurrence.                                                                                   | S    |
| SAL-06 | « Mes réservations » et bloc d'accueil « Mes prochaines réunions » ; notification de rappel (la veille) et d'annulation.                                      | S    |
| SAL-07 | Journal d'audit : création, modification, annulation (qui, quand, quelle salle).                                                                              | M    |
| SAL-08 | Option par salle : réservation soumise à validation d'un gestionnaire (salle de direction), sinon immédiate.                                                  | C    |

**Droits.** `rooms.read` (agent), `rooms.book` (agent), `rooms.manage` (gestionnaire : salles, annulation d'autrui,
validation). Les visiteurs non connectés ne voient pas le module (les réservations révèlent des réunions).

**Données.** `rooms_rooms`, `rooms_bookings` (contrainte d'exclusion des chevauchements sur salle + intervalle).

**Hors périmètre.** Synchronisation avec un agenda externe (Outlook, etc.), ressources autres que les salles (véhicules,
matériel), facturation.

**À trancher.** Heures d'ouverture et durée maximale d'une réservation ? Qui est « gestionnaire » (un rôle de plus, ou
`editor`/`admin` comme dans le manifeste actuel) ? Réservation visible avec son objet par tous, ou seulement « occupée » ?
Fuseau horaire : Africa/Dakar (UTC+0).

---

## 3. Formations (`training`, route `/formations`)

**Objectif.** Publier le catalogue des formations internes et gérer les inscriptions des agents.

| N°     | Exigence                                                                                                                                                         | Prio |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| FOR-01 | Catalogue : titre, description, public visé, durée, lieu ou mode (présentiel, à distance), intervenant, thème. Recherche et filtres par thème.                   | M    |
| FOR-02 | Sessions d'une formation : dates, capacité, date limite d'inscription, statut (ouverte, complète, terminée, annulée).                                            | M    |
| FOR-03 | Un agent s'inscrit à une session ouverte et se désinscrit avant la date limite ; au-delà de la capacité, liste d'attente avec promotion automatique.             | M    |
| FOR-04 | Un responsable de formation crée et modifie formations et sessions, voit les inscrits, exporte la liste (CSV), saisit la présence à l'issue de la session.        | M    |
| FOR-05 | Notifications : confirmation d'inscription, promotion depuis la liste d'attente, annulation ou changement de session, rappel la veille.                          | M    |
| FOR-06 | « Mes formations » : inscriptions à venir et historique des formations suivies (présence confirmée).                                                             | S    |
| FOR-07 | Supports de formation : fichiers joints à une session (analysés), visibles des inscrits seulement ou de tous les agents (choix du responsable).                  | S    |
| FOR-08 | Journal d'audit : création/modification de session, inscription, désinscription, saisie de présence. Bloc d'accueil « Prochaines formations ».                   | M    |
| FOR-09 | Attestation de présence en PDF.                                                                                                                                  | C    |

**Droits.** `training.read` (agent : catalogue, s'inscrire, « mes formations »), `training.manage` (responsable :
formations, sessions, inscrits, présences). Catalogue lisible des visiteurs ? **À trancher.**

**Données.** `training_courses`, `training_sessions`, `training_enrollments` (statut : inscrit, liste d'attente, annulé,
présent, absent).

**Hors périmètre.** Apprentissage en ligne (contenus vidéo, quiz), évaluation des acquis, budget et prise en charge.

**À trancher.** Qui est « responsable de formation » (nouveau rôle ?) ? Validation hiérarchique avant inscription ?
Le catalogue est-il public (visiteurs) ou réservé aux connectés ?

---

## 4. Documentation (`documentation`, route `/documentation`)

> Ajout du 2026-11-24 (demande du propriétaire du projet). **Réalisé** (v0.2.0) avec les valeurs par défaut décrites dans `docs/documentation.md`.

**Objectif.** Bibliothèque officielle des textes et procédures du ministère : lois, décrets, arrêtés, circulaires,
procédures internes, guides. Distincte de « Partage de données » (fichiers de travail par direction) : ici, un texte a une
référence, des dates et un statut, et la version en vigueur est claire.

| N°     | Exigence                                                                                                                                                         | Prio |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| DOC-01 | Un texte : titre, type (loi, décret, arrêté, circulaire, procédure, guide, autre), référence officielle (ex. « Décret n° 2024-123 »), date de signature, date d'entrée en vigueur, résumé, un fichier. | M    |
| DOC-02 | Statuts : Brouillon (invisible des lecteurs) → En vigueur → Abrogé. Un texte peut indiquer qu'il **remplace** un autre ; l'ancien est alors marqué abrogé et renvoie vers le nouveau. | M    |
| DOC-03 | Liste filtrée par type, statut et année, avec recherche sur le titre, la référence et le résumé, triée du plus récent au plus ancien ; page de détail avec historique (remplace / remplacé par). | M    |
| DOC-04 | Les responsables (`documentation.manage`) créent, modifient, publient, abrogent, remettent en brouillon et suppriment un brouillon.                              | M    |
| DOC-05 | Le fichier est analysé par l'antivirus avant d'être servi ; un texte ne se publie qu'avec un fichier ; chaque téléchargement est compté et tracé au journal.        | M    |
| DOC-06 | Recherche globale : les textes publiés seulement, jamais un brouillon.                                                                                          | M    |
| DOC-07 | Journal d'audit : création, modification, publication, abrogation, retour en brouillon, suppression, dépôt de fichier, téléchargement.                           | M    |

**Droits.** `documentation.read` (agents connectés), `documentation.manage` (éditeur, administrateur ; accordable à un rôle
dédié). Lecture réservée aux connectés par défaut (pas de lecture libre pour les visiteurs).

**Hors périmètre.** Plusieurs fichiers par texte, historique des modifications du contenu, aperçu en ligne du PDF,
indexation du contenu des fichiers (phase 7), notifications de nouveaux textes.

**À trancher.** Lecture libre pour les visiteurs ? Types de texte supplémentaires ? Plusieurs fichiers (annexes) par texte ?

---

## Estimation et ordre proposé

Chaque module est une livraison courte, indépendante (EM-03), sur le modèle des phases 2 à 6 : API + interface +
tests (unitaires, base, e2e, axe) + README + documentation. Ordre conseillé : **Support** (besoin le plus fréquent,
réutilise fichiers et notifications) → **Salles** (la contrainte de non-chevauchement est la seule difficulté technique)
→ **Formations**. Aucun n'a de dépendance vers l'Assistant documentaire (phase 7).

## Pour valider

Répondre, pour chaque module : exigences à garder / retirer / ajouter, rôles (nouveaux ou existants), et les points
« À trancher ». Je corrige ce document, puis je réalise les modules un par un (un manifeste `comingSoon` devient un vrai
module : `comingSoon` retiré, `defaultEnabled` à décider).
