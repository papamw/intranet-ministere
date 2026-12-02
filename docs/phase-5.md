# Phase 5 — Recherche et administration : bilan

Exigences réalisées : EF-04 (recherche globale), EF-62 (import CSV), EF-64 (export du journal), EF-65 (paramètres),
EF-66 (schéma d'architecture). Plan et décisions : `docs/phase-5-plan.md` ; recherche : `docs/search.md`.

**Statut : réalisée, critère d'acceptation vérifié le 10/11/2026** sur la pile réelle. En attente de votre validation
avant la phase 6.

## Critère d'acceptation

> La recherche ne renvoie jamais un contenu interdit à l'utilisateur.

Joué avec la pile réelle (`npm run test:fullstack`, test « phase 5 ») : trois fichiers de niveaux d'accès différents sont
déposés dans l'espace d'une direction et analysés par le vrai ClamAV. Avec le même texte cherché, le déposant trouve
les trois, un collègue de la direction deux (Ministère, Direction), un agent d'une autre direction un seul (Ministère),
un visiteur un seul. Dans l'interface, la barre du haut d'un agent d'une autre direction n'affiche que ce fichier.
Les tests d'intégration complètent par une table de cas pour chaque type de contenu : brouillon, publication en attente,
différée ou expirée, outil sans version saine ou infecté, outil retiré, application masquée, fichier non analysé.

Le même test joue l'import CSV (un fichier invalide ne crée rien ; un fichier valide crée deux comptes dont le mot de
passe provisoire fonctionne), l'export du journal (filtré, tracé, sans mot de passe) et les paramètres (nom et logo
visibles par un visiteur, logo servi seulement après analyse).

## Ce qui a été livré

| Partie | Contenu |
| ------ | ------- |
| Noyau 1.4.0 | `SearchRegistry` et route `GET /api/search` (lecture libre) ; extension `unaccent` de PostgreSQL ; `coreVersion` dans la liste des modules |
| Fournisseurs | actualités, documents (règles d'accès des listes), outils, applications — chacun applique ses droits |
| Interface de recherche | barre du haut → page de résultats groupés, extrait, date, « voir tous », pagination d'un type |
| Import CSV (EF-62) | modèle de fichier, aperçu, erreurs ligne par ligne, **tout ou rien**, 200 comptes au plus, mots de passe provisoires renvoyés une fois (téléchargeables en texte) et jamais au journal |
| Export du journal (EF-64) | CSV avec BOM et `;` (Excel en français), mêmes filtres que la liste, plafond de 50 000 lignes, export tracé, cellules neutralisées contre l'injection de formules |
| Paramètres (EF-65) | nom du ministère, durée de session, taille maximale, types de fichiers (jamais les logiciels) ; validés côté serveur, effet immédiat, journal avec ancienne et nouvelle valeur |
| Logo (EF-65) | PNG ou JPEG de 2 Mo au plus déposé via le noyau (type réel, antivirus), jamais servi avant analyse ; logo des jetons conservé par défaut ; `GET /api/branding` public |
| Architecture (EF-66) | schéma SVG généré depuis la table des modules (noyau, modules principaux et complémentaires, états), avec description et tableau équivalent |

## Vérifié

| Contrôle | Résultat |
| -------- | -------- |
| Tests d'intégration de l'API (PostgreSQL, base neuve) | 407 réussis, 3 ignorés (ClamAV réel, couverts par le parcours réel) |
| Tests unitaires de l'interface | 145 |
| Playwright, API simulée (1440 px et 390 px) | 164 réussis, 10 ignorés (hors parcours réel) |
| Accessibilité (axe-core) | résultats de recherche, import, paramètres, architecture : sans violation |
| Parcours réel Docker (acceptation) | 12 réussis sur 12 |
| ESLint, Prettier, règles du dépôt, dépendances entre modules, typecheck | 0 erreur |

## Écarts par rapport au plan

- **Moteur** : correspondance partielle sans accents (`unaccent` + `LIKE`) au lieu du texte intégral avec racines
  (`to_tsvector('french')`). Raison : sur des noms de fichiers, des sigles (« DSSI », « 7z ») et des noms propres, la
  racinisation gêne plus qu'elle n'aide ; le texte intégral relève de la phase 7. Le classement est « titre d'abord, puis
  récent », sans score de pertinence.
- **Liste déroulante instantanée** : non réalisée. La recherche part sur Entrée vers une page de résultats (plus simple
  au clavier et au lecteur d'écran). À rouvrir si vous la souhaitez.
- **Brouillons de l'auteur** : non cherchés (le plan les mentionnait). La recherche ne montre que le publié ; « Mes
  publications » reste le moyen de retrouver son travail en cours.
- **Mots de passe provisoires à l'import** : fichier texte et non CSV, car un tableur interprète un mot de passe qui
  commence par « - » ou « = » comme une formule.
- **Contrat du noyau** : passé de 1.3.0 à 1.4.0 (recherche, et options de dépôt par module de la phase 4).

## Décisions à confirmer

- **Durée de session** : bornée entre 5 et 480 minutes ; **taille de fichier** plafonnée à 200 Mo (plafond de Nginx).
- **Import** : 200 comptes par fichier ; au-delà, plusieurs fichiers.
- **Export** : séparateur « ; » et BOM UTF-8 pour Excel en français ; un autre séparateur est possible.
- Inchangé depuis les phases précédentes : conservation de la quarantaine (30 jours), source des signatures ClamAV en
  production (avant la phase 6), liste des applications DSSI réelles.

## Reste à faire

- Import CSV depuis l'interface avec un vrai fichier dans un navigateur (testé en unitaire et par l'API réelle).
- Indexation du contenu des documents : phase 7.
- Phase 6 : durcissement (limitation de débit sur la recherche et l'import), essai manuel au clavier et avec NVDA des
  nouvelles pages, recette de la section 11.
