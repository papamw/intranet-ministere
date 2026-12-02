# Formations

Exigences réalisées (priorité M de `docs/specifications-modules-complementaires.md`) : FOR-01, FOR-02, FOR-03, FOR-04,
FOR-05, FOR-08. Code : `apps/api/src/modules/training/`, `apps/web/src/modules/training/`.

## Décisions prises (25/11/2026)

| Question | Décision |
| -------- | -------- |
| Responsable de formation | Pas de nouveau rôle : permission `training.manage`, donnée par défaut à `editor` et `admin` |
| Catalogue | Réservé aux agents connectés (`training.read`) ; l'inscription exige un compte de toute façon |
| Validation hiérarchique avant inscription | Non, en version 1 |
| Périmètre | Priorités M seulement ; reportés : « Mes formations » (FOR-06), supports de formation (FOR-07), attestation PDF (FOR-09) |
| Fuseau | Africa/Dakar = UTC+0 : les heures sont lues et écrites en UTC |

## Règles

- **États d'une session** (calculés, jamais stockés sauf l'annulation) : ouverte, complète, inscriptions closes (date
  limite ou début dépassés), terminée, annulée.
- **Inscription** : jusqu'à la date limite. Au-delà de la capacité, liste d'attente ; le plus ancien est promu en premier.
  Se réinscrire après une annulation place en fin de file.
- **Désinscription** : jusqu'à la date limite. Libérer une place promeut automatiquement le premier de la liste
  d'attente, qui est notifié.
- **Capacité** : sous verrou de la ligne de session (`FOR UPDATE`) : des inscriptions simultanées ne dépassent jamais
  la capacité (testé avec 8 requêtes pour 3 places). Augmenter la capacité promeut la liste d'attente ; la descendre
  sous le nombre d'inscrits est refusé (409).
- **Annulation d'une session** : inscrits et liste d'attente sont notifiés ; plus aucune inscription possible.
- **Changement d'horaire** : les inscrits et la liste d'attente sont notifiés, le rappel est réarmé.
- **Présence** : saisie par le responsable à partir du début de la session, seulement pour les inscrits (pas la liste
  d'attente) : `present` ou `absent`.
- **Rappel** (FOR-05) : tâche récurrente toutes les heures ; elle prévient une seule fois les inscrits des sessions qui
  commencent dans les 24 heures.
- **Export CSV** : séparateur « ; », BOM UTF-8, cellules neutralisées contre l'injection de formules, tracé au journal,
  30 exports par heure et par compte.

## API (préfixe `/api/training`, session obligatoire)

| Méthode et route | Droit | Rôle |
| ---------------- | ----- | ---- |
| `GET /courses?q&theme&page` | `training.read` | catalogue (20 par page) ; recherche sans accents ni casse ; le responsable voit aussi les formations retirées |
| `POST /courses`, `PATCH /courses/:id` | `training.manage` | créer, modifier, retirer |
| `GET /courses/:id` | `training.read` | détail et sessions, avec ma position ; une formation retirée répond 404 à un agent |
| `POST /courses/:id/sessions` | `training.manage` | ajouter une session |
| `PATCH /sessions/:id`, `POST /sessions/:id/cancel` | `training.manage` | modifier, annuler |
| `POST /sessions/:id/enroll`, `POST /sessions/:id/unenroll` | `training.read` | s'inscrire, se désinscrire (409 si clos, complet pour la même personne, annulé, terminé) |
| `GET /sessions/:id/enrollments` | `training.manage` | inscrits et liste d'attente |
| `PUT /sessions/:id/attendance` `{entries}` | `training.manage` | présence |
| `GET /sessions/:id/export` | `training.manage` | CSV |

Recherche globale : fournisseur `training` (formations actives, agents connectés). Accueil : bloc « Prochaines
formations » (trois prochaines sessions, avec l'inscription de l'agent).

## Tests

API avec base : `training.integration.test.ts` (accès, catalogue, recherche, règles de session, liste d'attente,
promotion, concurrence, clôture, capacité, annulation, présence, export, rappel, accueil, journal). Interface :
`training.test.tsx`. Axe-core : `/formations`, `/formations/:id`, `/formations/nouvelle`,
`/formations/sessions/:id/inscrits` à 1440 et 390 px. Parcours réel Docker : le responsable crée une formation et une
session d'une place, deux agents s'inscrivent (l'un en liste d'attente), la désinscription promeut le second, notifié.

## Activation

Une installation neuve active le module. **Une instance existante garde l'état enregistré** (« bientôt disponible ») :
l'administrateur l'active dans Administration > Modules et choisit les rôles destinataires.

## Reste à faire

- Essai manuel au clavier et avec NVDA des pages Formations (`docs/accessibilite.md`).
- FOR-06, FOR-07, FOR-09 (priorités S et C), si la DSSI les veut.
- Le rappel part dans l'heure qui suit l'entrée dans la fenêtre de 24 heures, pas à une heure précise.
