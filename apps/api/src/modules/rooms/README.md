# Module « Réservation de salles » (`rooms`)

Calendrier de disponibilité des salles de réunion et réservation de créneaux, sans double réservation.

- **État** : réalisé (v0.2.0). Détails et décisions : `docs/rooms.md`.
- **Route de l'interface** : `/salles` ; routes de l'API sous `/api/rooms/`.
- **Droits** : `rooms.read` et `rooms.book` (agents, contributeurs, éditeurs, administrateurs), `rooms.manage`
  (éditeurs et administrateurs : catalogue des salles, annulation de la réservation d'autrui). Jamais les visiteurs.
- **Tables** : `rooms_rooms`, `rooms_bookings` (contrainte d'exclusion PostgreSQL contre les chevauchements).
- **Notifications** : `rooms.cancelled` (annulation par un gestionnaire, avec le motif).
- **Audit** : `rooms.room_created`, `rooms.room_updated`, `rooms.booking_created`, `rooms.booking_updated`,
  `rooms.booking_cancelled`.
- **Paramètres** (table `settings`, valeurs par défaut) : `rooms.opening_hour` = 8, `rooms.closing_hour` = 18,
  `rooms.max_hours` = 4. Pas encore d'écran d'administration pour les modifier.

Contrat du module : `src/core/modules/manifest.ts`. Règles de modularité : EM-01 à EM-07 du cahier des charges.
