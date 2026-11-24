# Support informatique

Exigences : SUP-01 à SUP-08 (`docs/specifications-modules-complementaires.md`, proposition validée avec les valeurs par
défaut ci-dessous). Code : `apps/api/src/modules/support/`, `apps/web/src/modules/support/`.

## Cycle d'une demande

`Nouvelle` → `En cours` → `En attente de l'agent` → `Résolue` → `Fermée`.

- Un technicien peut passer la demande à n'importe quel statut (autre que l'actuel).
- La réponse **publique** d'un technicien à une demande « Nouvelle » la passe « En cours » ; l'attribution d'une demande
  « Nouvelle » aussi.
- La réponse du demandeur à une demande « En attente de l'agent », « Résolue » ou « Fermée » la remet « En cours »
  (c'est ainsi qu'il la rouvre). Un technicien ne répond plus à une demande fermée (409).
- Le demandeur ne peut que **fermer** sa demande ; tout autre changement de statut est réservé aux techniciens.
- La note interne (`internal: true`) est réservée aux techniciens, invisible du demandeur, n'envoie aucune
  notification et ne change pas le statut.

## Confidentialité

Une demande d'autrui répond **404** à un agent (lecture, réponse, statut, pièce jointe) : son existence n'est pas
révélée. La liste « toutes les demandes » (`scope=all`) répond 403 à un agent. L'accès d'un technicien à la demande
d'un autre est journalisé (`support.viewed`). La recherche filtre dans la requête, jamais après coup.

## API (préfixe `/api/support`, session obligatoire)

| Méthode et route | Droit | Rôle |
| --- | --- | --- |
| `GET /tickets?scope=mine\|all&status&category&urgency&assignee=me\|none\|<id>&page&pageSize` | `support.create` (`all` : `support.manage`) | liste paginée |
| `POST /tickets` `{title, category, description, urgency}` | `support.create` | création, numéro `S-AAAA-NNNN`, notifie les techniciens |
| `GET /tickets/:id` | `support.create` (propriétaire) ou `support.manage` | détail, échanges, pièces jointes, `abilities` |
| `POST /tickets/:id/messages` `{body, internal}` | idem | réponse ou note interne |
| `POST /tickets/:id/assign` `{assigneeId \| null}` | `support.manage` | attribution (le technicien doit porter `support.manage`) |
| `POST /tickets/:id/status` `{status}` | `support.create` (fermer) / `support.manage` (tout) | changement de statut |
| `GET /assignees` | `support.manage` | techniciens attribuables |
| `POST /tickets/:id/attachments` (multipart, champ `file`) | propriétaire ou technicien | pièce jointe, analysée par l'antivirus ; dix au plus |
| `GET /tickets/:id/attachments/:attachmentId` | propriétaire ou technicien | téléchargement ; **404 tant que le fichier n'est pas sain** |

Catégories : `workstation`, `mail`, `network`, `application`, `other`. Urgences : `normal`, `high`.

## Décisions prises (valeurs par défaut de la proposition)

- **Pas de nouveau rôle** : « technicien » = permission `support.manage`, accordée par défaut aux rôles `editor` et
  `admin` ; l'administrateur peut la donner à un rôle dédié sans toucher au code.
- **Notifications dans l'application seulement** (cloche) : il n'y a pas de serveur de messagerie dans le périmètre.
- **Pas de clôture automatique** des demandes résolues.
- **Pas de statistiques** (SUP-09, priorité « Could »).
- Activé par défaut à l'installation ; une instance existante garde son état (l'administrateur l'active dans
  Administration > Modules).

## Tests

API avec base : `support.integration.test.ts` (accès, confidentialité, cycle, attribution, notifications, audit,
recherche, pièces jointes saine et infectée). Interface : `support.test.tsx`. Bout en bout : `e2e/support.spec.ts`,
audits axe de `/support`, `/support/nouvelle`, `/support/toutes`, `/support/:id`, et le parcours réel de
`fullstack.spec.ts` (ClamAV réel, trois comptes).

## Reste à faire

- Essai manuel au clavier et avec NVDA des pages Support (`docs/accessibilite.md`).
- SUP-09 (statistiques) et clôture automatique, si la DSSI les veut.
