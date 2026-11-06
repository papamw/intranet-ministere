# Tâches de fond et notifications (phase 2, noyau)

Exigences : EF-05 ; décision AD-05. Code : `apps/api/src/core/jobs/`, `apps/api/src/core/notifications/`.

## File de tâches (`JobQueue`, `JobRunner`)

File durable dans la table `jobs` : les tâches survivent à un redémarrage, sans service supplémentaire.

| Élément | Comportement |
| ------- | ------------ |
| Inscription | un module inscrit un gestionnaire pour un type préfixé de son nom : `jobs.register('news.archive', handler)` (dans `onModuleInit`) |
| Mise en file | `enqueue(type, payload, { runAt?, maxAttempts? })` ; `enqueueUnique(type)` n'ajoute rien s'il y a déjà une tâche du même type en attente ou en cours |
| Réservation | `FOR UPDATE SKIP LOCKED` : un seul exécuteur prend une tâche, même en parallèle |
| Échec | nouvelle tentative avec un délai croissant (20 s, 40 s, 80 s… plafonné à 1 h) ; après `maxAttempts` (3 par défaut) la tâche passe à `failed` en gardant la dernière erreur |
| Exécuteur disparu | une tâche « en cours » depuis plus de 5 minutes est reprise, ou abandonnée si elle a épuisé ses tentatives |
| Module retiré du code | une tâche sans gestionnaire est repoussée de 10 minutes, sans compter de tentative, et reprendra si le module revient |
| Récurrence | `JobRunner.every(type, ms)` : une instance à la fois |

L'exécuteur tourne dans le processus de l'API (`JOBS_POLL_MS`, 2 s par défaut ; `JOBS_ENABLED=false` le coupe). Les tests le pilotent à la main (`queue.drain()`, `runner.tick()`).

## Notifications (`NotificationService`)

Une ligne par destinataire dans `notifications` (type, contenu, lien, lue, date).

- **Types déclarés** : un module les liste dans son manifeste (`notificationTypes`, préfixe `<id>.`) ; émettre un type non déclaré est une erreur. Le noyau ne connaît aucun module par son nom.
- **`notifyUsers(type, userIds, input)`** : écriture immédiate pour quelques destinataires connus (l'auteur d'un refus, par exemple).
- **`broadcast(type, audience, input)`** : diffusion par la file de tâches, pour les audiences larges. Audiences : `all`, `permission` (les détenteurs d'une permission, par exemple les éditeurs), `users`. Écriture par lots de 500, sans doublon.
- Seuls les **comptes actifs** reçoivent une notification ; `exceptUserId` écarte l'auteur de l'action.

### Routes (utilisateur connecté, ses propres notifications seulement)

| Route | Rôle |
| ----- | ---- |
| `GET /api/notifications` | liste, plus récentes d'abord ; `unread=true`, `page`, `pageSize` (≤ 50) ; renvoie aussi `unread`, le compteur de la cloche |
| `POST /api/notifications/:id/read` | marque une notification comme lue (idempotent ; 404 si elle n'est pas à l'utilisateur) |
| `POST /api/notifications/read-all` | marque tout comme lu |

## Contrat du noyau 1.1.0

`CORE_VERSION` passe de 1.0.0 à 1.1.0 (`core/modules/version.ts`). Le manifeste gagne deux champs facultatifs, donc les modules existants (`minCoreVersion: 1.0.0`) restent compatibles :

- `notificationTypes` : `{ type, label }[]` (EF-05) ;
- `homeBlocks` : `{ id, title, order, column }[]`, blocs de la page d'accueil (EF-14) — consommés à l'étape « Accueil ».

## Reste à faire (phase 2)

- Cloche de l'interface (compteur, liste, marquage lu) ; premiers émetteurs : module Actualités.
