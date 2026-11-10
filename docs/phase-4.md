# Phase 4 — Outils et applications : bilan

Exigences réalisées : EF-40 à EF-45 (outils), EF-50 à EF-55 (applications), ES-06. Plan et décisions :
`docs/phase-4-plan.md` ; routes : `docs/tools-api.md`.

**Statut : réalisée, critère d'acceptation vérifié le 10/11/2026** sur la pile réelle. En attente de votre validation
avant la phase 5.

> **Mise à jour du 10/11/2026** : le téléchargement des outils est ouvert à tous, sans connexion (le plan prévoyait les
> agents connectés). Les passages ci-dessous qui disent le contraire sont remplacés par cette règle.

## Critère d'acceptation

> Un outil est ajouté, téléchargé et son empreinte vérifiée avec `certutil` ; une application est créée et son lien
> s'ouvre.

Joué avec la pile réelle (`npm run test:fullstack`, test « phase 4 ») : l'administrateur ajoute un outil et dépose un
exécutable ; le vrai ClamAV l'analyse ; un agent voit la carte, affiche l'empreinte SHA-256 avec les commandes
`certutil` et `sha256sum`, télécharge le fichier — **le SHA-256 du fichier téléchargé est égal à l'empreinte affichée**,
ce que `certutil -hashfile` calculerait. Un visiteur non connecté télécharge le même fichier (200) ; un agent ne peut
ni ajouter un outil ni déposer un binaire (403). L'administrateur crée une application ; le clic d'un agent est compté
puis redirigé (nouvel onglet), l'application en maintenance est désactivée dans l'interface et refusée par le serveur.

## Ce qui a été livré

| Partie | Contenu |
| ------ | ------- |
| Noyau | types de logiciels (`exe`, `msi`, `7z`, `deb`, `rpm`, `iso`) vérifiables par signature, **acceptés seulement quand un module les demande** (`ReceiveOptions.extensions`) ; taille maximale propre au module (`maxMb`) |
| Outils | catalogue en cartes, pack recommandé (un seul), filtres par catégorie, versions conservées avec empreinte calculée par le serveur, téléchargement compté et journalisé, demandes de logiciel avec réponse, administration (outils, versions, catégories) |
| Applications | fiches par domaine, ordre, masquage, statut (production, test, maintenance), accès par le serveur (clic compté, redirection), guide, idées avec réponse, administration (fiches, domaines) |
| Nginx | une seule copie de `X-Content-Type-Options` sur les réponses de l'API |

## Vérifié

| Contrôle | Résultat |
| -------- | -------- |
| Tests d'intégration de l'API (PostgreSQL, base neuve) | 377 réussis, 3 ignorés (ClamAV réel, couverts par le parcours réel) |
| Tests unitaires de l'interface | 129 |
| Playwright, API simulée (1440 px et 390 px) | 154 réussis, 10 ignorés (hors parcours réel) |
| Accessibilité (axe-core) | pages Outils (catalogue, demandes, gestion) et Applications (liste, idées, gestion) sans violation |
| Parcours réel Docker (acceptation) | 11 réussis sur 11 |
| ESLint, Prettier, règles du dépôt, contrôle des dépendances entre modules, typecheck | 0 erreur |

## Écarts par rapport au plan

- **Catégories et domaines** : pas de tables `tools_categories` / `applications_domains`. Le noyau avait déjà la table
  `categories` (colonne `kind`, valeurs `tool` et `application` prévues) : les deux modules l'utilisent, comme les
  Actualités. Moins de code, même comportement.
- **Accès à une application** : le bouton passe par `GET /applications/:id/open`, qui compte le clic puis redirige. Le
  compteur ne dépend donc pas du navigateur, et la maintenance est refusée par le serveur même si l'adresse est devinée.
  Conséquence : l'adresse d'accès n'est montrée qu'à l'administrateur.
- **Idées d'application** : comme les demandes de logiciel, elles ont un statut et une réponse (non prévu en détail
  par EF-55, ajouté par cohérence avec EF-45) ; à confirmer.
- **Droit d'ouvrir une application** : réservé aux agents connectés (le clic est compté, et la connexion sert à agir,
  AD-11) ; les fiches se lisent sans connexion. Même règle que le téléchargement d'un outil.
- **Contrat du noyau** : `ReceiveOptions` gagne `extensions` et `maxMb` (ajout compatible) ; version du contrat
  inchangée (1.3.0) — à passer en 1.4.0 si vous préférez tracer l'ajout.

## Décisions à confirmer

- **Plafond de taille d'un fichier d'outil** : 200 Mo par défaut (`tools.max_size_mb`, égal au plafond technique de
  Nginx). Un pack plus gros demande de relever les deux.
- **Liste des applications DSSI réelles** (section 11) : les fiches de départ sont à créer par l'administrateur ; aucune
  donnée d'exemple n'est installée.
- **Signatures ClamAV en production** et **durée de la quarantaine** : inchangé depuis la phase 3 (avant la phase 6).

## Reste à faire

- Parcours e2e de dépôt d'une version depuis l'interface (le dépôt par navigateur n'est testé qu'avec l'API réelle).
- Retrait définitif d'un outil (aujourd'hui : retrait du catalogue, versions conservées) et nettoyage des fichiers
  des versions anciennes — à décider.
- Recherche globale dans les outils et applications (EF-04) : phase 5.
- Phase 6 : essai manuel au clavier et avec NVDA des nouvelles pages.
