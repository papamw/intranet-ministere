# Module « Formations » (`training`)

Catalogue des formations internes, sessions, inscriptions avec liste d'attente, présence et export.

- **État** : réalisé (v0.2.0). Détails et décisions : `docs/training.md`.
- **Route de l'interface** : `/formations` ; routes de l'API sous `/api/training/`.
- **Droits** : `training.read` (agents, contributeurs, éditeurs, administrateurs), `training.manage` (éditeurs et
  administrateurs : formations, sessions, inscrits, présence, export). Jamais les visiteurs.
- **Tables** : `training_courses`, `training_sessions`, `training_enrollments`.
- **Notifications** : `training.enrolled`, `training.promoted`, `training.session-changed`,
  `training.session-cancelled`, `training.reminder`.
- **Audit** : `training.course_created`, `course_updated`, `session_created`, `session_updated`, `session_cancelled`,
  `enrolled`, `waitlisted`, `unenrolled`, `promoted`, `attendance_recorded`, `exported`.
- **Accueil** : bloc « Prochaines formations ». **Recherche globale** : fournisseur `training`.
- **Tâche récurrente** : `training.reminders` (toutes les heures) : rappel des sessions des 24 prochaines heures.
- **Paramètres** : aucun.

Contrat du module : `src/core/modules/manifest.ts`. Règles de modularité : EM-01 à EM-07 du cahier des charges.
