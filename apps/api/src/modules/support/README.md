# Module « Support informatique » (`support`)

Demandes d’assistance adressées à la DSSI : un agent crée une demande et la suit ; les techniciens la traitent
(attribution, statut, réponses, notes internes). Spécification : `docs/specifications-modules-complementaires.md` (SUP-01
à SUP-08) ; détails d'API et décisions : `docs/support.md`.

- **État** : actif (v0.2.0). Route de l'interface : `/support` ; routes de l'API sous `/api/support/`.
- **Accès** : agents connectés seulement ; jamais les visiteurs (les demandes contiennent des données personnelles).
- **Droits** :
  - `support.create` — créer une demande, lire, compléter et fermer **les siennes** (agent, contributeur, éditeur, admin) ;
  - `support.manage` — technicien : toutes les demandes, attribution, statut, notes internes (éditeur, admin par défaut ;
    l'administrateur peut l'accorder à un rôle dédié dans Administration > Rôles).
- **Tables** : `support_tickets`, `support_counters` (numéro `S-AAAA-NNNN`, atomique), `support_messages` (dont notes
  internes), `support_attachments` (fichier stocké par le noyau, servi seulement une fois analysé).
- **Événements (notifications)** : `support.created` (techniciens), `support.replied`, `support.assigned`,
  `support.status` (demandeur), `support.quarantined` (déposant).
- **Journal d'audit** : `support.created`, `viewed` (accès d'un technicien à la demande d'autrui), `replied`,
  `note_added`, `assigned`, `unassigned`, `status_changed`, `attachment_added`, `attachment_downloaded`.
- **Accueil** : bloc « Mes demandes en cours » (`my-requests`) et bouton « Demander de l’aide ».
- **Recherche** : un agent retrouve ses demandes, un technicien toutes ; les notes internes ne sont pas indexées.
- **Paramètres** : aucun pour l'instant.

Contrat du module : `src/core/modules/manifest.ts`. Règles de modularité : EM-01 à EM-07 du cahier des charges.
