# Module « Accueil » (`home`)

Page d'accueil : salutation, annonce épinglée, accès rapides, blocs des modules actifs.

- **État** : noyau : toujours actif (phase 2).
- **Route de l'interface** : `/` ; routes de l'API sous `/api/home/`.
- **Droits** :
  Aucune pour l'instant.
- **Tables** : aucune.
- **Événements** : aucun pour l'instant.
- **Paramètres** : aucun pour l'instant.

Module du noyau : ne peut pas être désactivé (EF-61). Ses blocs (EF-10 à EF-14) sont réalisés en phase 2.

Contrat du module : `src/core/modules/manifest.ts`. Règles de modularité : EM-01 à EM-07 du cahier des charges.
