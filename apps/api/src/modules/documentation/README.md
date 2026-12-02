# Module « Documentation » (`documentation`)

Bibliothèque officielle des textes et procédures du ministère : lois, décrets, arrêtés, circulaires, procédures, guides.
Spécification : `docs/specifications-modules-complementaires.md` (DOC-01 à DOC-07) ; API et décisions :
`docs/documentation.md`.

- **État** : actif (v0.2.0). Route de l'interface : `/documentation` ; routes de l'API sous `/api/documentation/`.
- **Accès** : agents connectés seulement ; pas de lecture libre pour les visiteurs.
- **Droits** :
  - `documentation.read` — lire les textes publiés et télécharger leur fichier (agent, contributeur, éditeur, admin) ;
  - `documentation.manage` — créer, modifier, publier, abroger, remettre en brouillon, supprimer, joindre le fichier
    (éditeur, admin par défaut ; accordable à un rôle dédié dans Administration > Rôles).
- **Tables** : `documentation_texts` (un texte, son statut, son fichier stocké par le noyau, le texte qu'il remplace,
  le compteur de téléchargements).
- **Événements (notifications)** : `documentation.quarantined` (déposant d'un fichier infecté).
- **Journal d'audit** : `documentation.created`, `updated`, `published`, `repealed`, `unpublished`, `deleted`,
  `file_added`, `file_downloaded`.
- **Recherche** : les textes publiés seulement (titre, référence, résumé), jamais un brouillon, même pour un responsable.
- **Paramètres** : aucun pour l'instant.

Contrat du module : `src/core/modules/manifest.ts`. Règles de modularité : EM-01 à EM-07 du cahier des charges.
