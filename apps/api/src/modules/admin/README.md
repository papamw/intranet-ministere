# Module « Administration » (`admin`)

Modules, rôles, utilisateurs, journal d’audit et paramètres du noyau.

- **État** : noyau : toujours actif (phase 1).
- **Route de l'interface** : `/admin` ; routes de l'API sous `/api/admin/`.
- **Droits** :
  Aucune pour l'instant.
- **Tables** : aucune (utilise les tables du noyau).
- **Événements** : aucun pour l'instant.
- **Paramètres** : aucun pour l'instant.

Module du noyau, visible des administrateurs seulement. Les routes `/api/admin/…` du noyau (par exemple `admin/modules`) sont servies par le noyau.

Contrat du module : `src/core/modules/manifest.ts`. Règles de modularité : EM-01 à EM-07 du cahier des charges.
