# Module « Partage de données » (`documents`)

Espaces documentaires par direction avec niveaux d’accès.

- **État** : page vide du gabarit ; fonctions réalisées dans la phase indiquée (phase 3).
- **Route de l'interface** : `/documents` ; routes de l'API sous `/api/documents/`.
- **Droits** :
- `documents.upload` : contributor, admin
- **Tables** : `spaces`, `folders`, `files`, `file_access` (phase 3).
- **Événements** : aucun pour l'instant.
- **Paramètres** : aucun pour l'instant.

Droits vérifiés à chaque lecture et téléchargement (EF-33), antivirus (EF-34).

Contrat du module : `src/core/modules/manifest.ts`. Règles de modularité : EM-01 à EM-07 du cahier des charges.
