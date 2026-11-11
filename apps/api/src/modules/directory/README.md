# Module « Annuaire des agents » (`directory`)

Module d'essai de la phase 6 : prouve le mécanisme de modules (aucune modification du noyau). Recherche d'un agent par
nom, courriel ou direction, en lecture seule, à partir des comptes utilisateurs actifs.

- **Route de l'interface** : `/annuaire` ; routes de l'API sous `/api/directory/`.
- **Droits** : `directory.read` (agent, contributeur, éditeur, administrateur). Jamais les visiteurs : ce sont des
  données personnelles, l'annuaire n'est pas en lecture libre.
- **Données exposées** : prénom, nom, courriel, direction. Ni matricule, ni rôles, ni connexions. Comptes désactivés exclus.
- **Routes** : `GET /api/directory?q=&department=&page=` (25 par page), `GET /api/directory/departments`.
- **Recherche globale** : fournisseur `directory` (même droit).
- **Tables** : aucune (lecture des comptes). **Événements** : aucun. **Paramètres** : aucun.
- **Champs non disponibles** : fonction et téléphone n'existent pas dans le modèle de comptes ; à ajouter si la DSSI le demande.

Contrat du module : `src/core/modules/manifest.ts`. Règles de modularité : EM-01 à EM-07 du cahier des charges.
