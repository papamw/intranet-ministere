# Réservation de salles

Exigences réalisées (priorité M de `docs/specifications-modules-complementaires.md`) : SAL-01, SAL-02, SAL-03, SAL-04,
SAL-07. Code : `apps/api/src/modules/rooms/`, `apps/web/src/modules/rooms/`.

## Décisions prises (25/11/2026)

| Question | Décision |
| -------- | -------- |
| Heures d'ouverture, durée maximale | 8 h à 18 h, 4 h au plus, par tranches de 30 minutes, dans une même journée (paramètres `rooms.*` de la table `settings`) |
| Gestionnaire | Pas de nouveau rôle : permission `rooms.manage`, donnée par défaut à `editor` et `admin` |
| Ce que voit un autre agent | « Occupée » seulement ; l'objet et le demandeur sont montrés au demandeur et aux gestionnaires |
| Visiteurs | Aucun accès (une réservation révèle une réunion) |
| Périmètre | Priorités M seulement ; reportés : récurrence (SAL-05), rappels et bloc d'accueil (SAL-06), validation par salle (SAL-08) |
| Fuseau | Africa/Dakar = UTC+0 : les heures sont lues et écrites en UTC |

## Anti-chevauchement

Garanti **par la base**, pas par le code : contrainte d'exclusion `rooms_bookings_no_overlap`
(`EXCLUDE USING gist (room_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&) WHERE (status = 'confirmed')`,
extension `btree_gist`). Deux requêtes simultanées pour le même créneau : une réussit, l'autre répond 409 (testé avec
8 requêtes concurrentes). Les créneaux contigus sont permis ; une annulation libère le créneau. Cette contrainte est
écrite à la main dans la migration `rooms_module` : **ne pas la perdre en régénérant une migration**.

## API (préfixe `/api/rooms`, session obligatoire)

| Méthode et route | Droit | Rôle |
| ---------------- | ----- | ---- |
| `GET /` | `rooms.read` | salles actives (toutes pour un gestionnaire) |
| `POST /`, `PATCH /:id` | `rooms.manage` | créer, modifier, fermer ou rouvrir une salle |
| `GET /availability?date=AAAA-MM-JJ` | `rooms.read` | occupation de la journée (aujourd'hui par défaut) |
| `POST /bookings` `{roomId, title, startsAt, endsAt, attendees}` | `rooms.book` | réservation ; 400 règle violée, 409 créneau pris |
| `PATCH /bookings/:id` | `rooms.book` (demandeur) | modification ; la réservation d'autrui répond 404 |
| `POST /bookings/:id/cancel` `{reason?}` | `rooms.book` | demandeur : sans motif ; gestionnaire sur autrui : motif obligatoire, demandeur notifié ; 409 si déjà annulée |
| `GET /bookings/mine` | `rooms.book` | mes réservations (à venir et 30 derniers jours, annulées comprises) |

Règles refusées (400) : fin avant début, créneau non aligné sur 30 minutes, hors des heures d'ouverture ou sur deux
jours, plus de 4 h, plus de participants que la capacité, créneau passé, salle fermée.

## Tests

API avec base : `rooms.integration.test.ts` (accès, catalogue, règles, chevauchement, concurrence, confidentialité,
modification, annulation, notification, journal). Interface : `rooms.test.tsx`. Axe-core : `/salles`,
`/salles/reserver`, `/salles/mes-reservations`, `/salles/gestion` à 1440 et 390 px. Parcours réel Docker : un
gestionnaire crée une salle, un agent réserve, un autre ne voit que « Occupée » et reçoit 409 sur le créneau pris.

## Activation

Une installation neuve active le module. **Une instance existante garde l'état enregistré** (« bientôt disponible ») :
l'administrateur l'active dans Administration > Modules et choisit les rôles destinataires.

## Reste à faire

- Essai manuel au clavier et avec NVDA des pages Salles (`docs/accessibilite.md`).
- Écran d'administration des heures d'ouverture et de la durée maximale (aujourd'hui : valeurs par défaut).
- SAL-05, SAL-06, SAL-08 (priorités S et C), si la DSSI les veut.
