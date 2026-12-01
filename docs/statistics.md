# Module « Statistiques »

Demande du porteur du projet (01/12/2026) : la direction a une branche statistiques, qui dispose d'un onglet dans la
rangée du haut. Ce module ne figure pas au cahier des charges ; ce document fixe son périmètre.

## Périmètre

| N° | Exigence |
| -- | -------- |
| STA-01 | Onglet « Statistiques » (`/statistiques`), rangée du haut. |
| STA-02 | Publications : titre, type (rapport, annuaire, bulletin, tableau de données, note, autre), année de référence facultative, résumé, un fichier. |
| STA-03 | Brouillon puis publication ; remise en brouillon ; suppression d'un brouillon seulement. Publication refusée sans fichier analysé et sain. |
| STA-04 | Liste, recherche, filtres par type et année ; recherche globale. |
| STA-05 | Consultation et téléchargement ouverts à tous, **visiteurs compris**. Un brouillon n'existe que pour les responsables. |
| STA-06 | L'administrateur désigne nommément les responsables (onglet « Responsables ») ; ils déposent et publient. |

Hors périmètre (non demandés) : chiffres clés et graphiques, demandes de données, bloc d'accueil.

## Droits

L'application n'a que les cinq rôles du cahier des charges (EF-63) : la désignation se fait donc par une liste propre au
module (`statistics_managers`), sans modifier le noyau. Est responsable : un agent de la liste, ou qui détient
`statistics.manage` (administrateur par défaut). Seul `statistics.manage` permet de modifier la liste. Le serveur
vérifie ces droits à chaque appel ; ajouts et retraits sont journalisés et prennent effet immédiatement.

## API (`/api/statistics`)

| Route | Accès |
| ----- | ----- |
| `GET me`, `publications`, `publications/:id`, `publications/:id/file`, `years` | tous (visiteurs compris) ; brouillons : responsables |
| `POST publications`, `PATCH`/`DELETE publications/:id`, `POST …/publish`, `…/unpublish`, `…/file` | responsables |
| `GET managers`, `GET candidates?q=`, `POST managers`, `DELETE managers/:userId` | `statistics.manage` |

## Décisions et points à confirmer

- Un seul fichier par publication ; pour joindre un PDF et un tableur, créer deux publications ou une archive ZIP.
- Le fichier d'une publication en ligne ne se remplace pas : la remettre en brouillon d'abord.
- Les types de publication sont une proposition, à confirmer par la branche statistiques.
- Les téléchargements des visiteurs sont comptés et journalisés sans identité (adresse IP seulement).
- **Écart avec la section 4 du cahier des charges** : avec 8 onglets en haut, la largeur de 168 px ne tient pas entre
  1281 et 1439 px ; les onglets y passent à 150 px, en 12,5 px.

## Mise en service

Sur une instance existante, la mise à jour crée les tables et active le module. Se connecter en administrateur, puis
**Statistiques > Responsables** pour désigner les agents de la branche.
