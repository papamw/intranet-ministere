# Module « Actualités et annonces » (`news`)

Publication et validation des communications internes.

- **État** : page vide du gabarit ; fonctions réalisées dans la phase indiquée (phase 2).
- **Route de l'interface** : `/actualites` ; routes de l'API sous `/api/news/`.
- **Droits** :
- `news.publish` : editor, admin
- **Tables** : `news_*`, `categories`, `events` (phase 2).
- **Événements** : aucun pour l'instant.
- **Paramètres** : aucun pour l'instant.

Circuit de validation EF-23, notes de service EF-24.

Contrat du module : `src/core/modules/manifest.ts`. Règles de modularité : EM-01 à EM-07 du cahier des charges.
