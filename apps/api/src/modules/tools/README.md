# Module « Outils informatiques » (`tools`)

Catalogue de logiciels validés, avec empreintes de vérification.

- **État** : page vide du gabarit ; fonctions réalisées dans la phase indiquée (phase 4).
- **Route de l'interface** : `/outils` ; routes de l'API sous `/api/tools/`.
- **Droits** :
- `tools.manage` : admin
- **Tables** : `tools`, `tool_versions`, `tool_requests` (phase 4).
- **Événements** : aucun pour l'instant.
- **Paramètres** : aucun pour l'instant.

Empreinte SHA-256 calculée par le serveur (ES-06).

Contrat du module : `src/core/modules/manifest.ts`. Règles de modularité : EM-01 à EM-07 du cahier des charges.
