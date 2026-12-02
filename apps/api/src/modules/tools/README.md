# Module « Outils informatiques » (phase 4)

Catalogue de logiciels validés (EF-40 à EF-45, ES-06). Dépend du noyau seulement.

- **Lecture libre** (AD-11) : catalogue, versions et empreintes se lisent sans connexion. Le **téléchargement** exige
  une connexion et est compté, tracé au nom de l'agent.
- **Ajout réservé à l'administrateur** (`tools.manage`). Le fichier passe par le noyau : liste d'extensions propre au
  catalogue (`exe`, `msi`, `zip`, `7z`, `deb`, `rpm`, `iso`), type réel vérifié, analyse antivirus, empreinte SHA-256
  calculée par le serveur. Ces extensions ne sont jamais admises par la liste blanche générale (Partage de données…).
- Plafond de taille : paramètre `tools.max_size_mb` (200 Mo par défaut, égal au plafond technique de Nginx).
- Une version non analysée ou infectée n'est ni listée ni servie aux agents (404) ; l'administrateur la voit avec son état.
- Catégories : table `categories` du noyau (`kind = tool`). Pack recommandé : l'outil `featured` (un seul).
- Demandes de logiciel : statuts `received`, `studying`, `accepted`, `refused` ; l'administrateur est notifié d'une
  nouvelle demande, le demandeur de la réponse.

Routes : `docs/tools-api.md`.
