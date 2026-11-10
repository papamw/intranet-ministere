# Phase 5 — Recherche et administration : plan

Exigences visées (section 10) : EF-04 (recherche globale), EF-62 (import CSV), EF-64 (export du journal), EF-65
(paramètres), EF-66 (schéma d'architecture).

Critère d'acceptation : _la recherche ne renvoie jamais un contenu interdit à l'utilisateur._

**Statut : réalisée, acceptation vérifiée** — bilan dans `docs/phase-5.md` (écarts par rapport à ce plan inclus). Branche `phase-5-recherche-administration`, issue de `phase-4-outils-applications`.

## Recherche globale (EF-04)

Le noyau ne connaît aucun module (EM-01) : la recherche est un **point d'extension**. Chaque module déclare un
fournisseur de recherche ; le noyau interroge tous les fournisseurs des modules **actifs**, avec l'identité de l'appelant,
et groupe les résultats par type.

| Élément | Réalisation |
| ------- | ----------- |
| Contrat du noyau 1.4.0 | `SearchRegistry.register(type, provider)` ; un fournisseur reçoit (texte, lecteur, limite) et renvoie des résultats (titre, extrait, lien, date). Version mineure, compatible |
| Droits | **chaque fournisseur applique les règles de son module** : actualités publiées et visibles (et brouillons de l'auteur), documents selon le niveau d'accès (même fonction que la liste, ES-03), outils actifs ayant une version saine, applications visibles. Un fichier non analysé ou infecté n'apparaît jamais |
| Moteur | PostgreSQL : texte intégral en français (`unaccent` + `to_tsvector('french')`) avec repli sur la recherche partielle des noms ; pas de service externe (ENF-05) |
| Visiteurs | Autorisés : ils cherchent dans ce qu'ils peuvent déjà lire (AD-11) |
| Route | `GET /api/search?q=&type=` : au plus 5 résultats par type dans la liste groupée, `type=` pour tout voir d'un type (pagination de 25) ; requête de 2 caractères au moins, 100 au plus |
| Module désactivé | ses résultats disparaissent (EM-02) |
| Interface | la barre du haut existe déjà : liste déroulante de résultats groupés (clavier, lecteurs d'écran), page « Résultats » avec filtres par type, message si rien |
| Extension IA | la phase 7 s'y raccorde (« Demander à l'assistant » dans une recherche sans résultat, EF-79) |

## Administration

| Exigence | Réalisation |
| -------- | ----------- |
| EF-62 import CSV | fichier CSV (matricule, prénom, nom, courriel, direction, rôles) ; **aperçu puis tout ou rien** : toutes les lignes sont vérifiées, les erreurs listées ligne par ligne, rien n'est créé tant qu'une ligne est invalide ; mots de passe provisoires affichés une seule fois (téléchargeables en CSV) ; journal d'audit ; modèle de fichier téléchargeable |
| EF-64 export du journal | export CSV du journal filtré (date, utilisateur, action), sans mot de passe ni jeton (ES-09) ; l'export est lui-même tracé ; plafond de lignes |
| EF-65 paramètres | écran Administration > Paramètres : nom du ministère, **logo (PNG/JPEG déposé via le noyau)**, durée de session, taille maximale des fichiers, types autorisés (parmi ceux que le serveur sait vérifier) ; validation côté serveur, journal d'audit ; effet sans redémarrage |
| EF-66 architecture | page Administration > Architecture : schéma du noyau et des modules installés, généré depuis la table des modules (état, version, dépendances au noyau), en SVG accessible avec liste équivalente |

## Étapes

1. **Noyau : recherche** — registre, contrat 1.4.0, route, tests de l'orchestration (module désactivé, fournisseur en échec).
2. **Fournisseurs** — actualités, documents, outils, applications ; tests de droits par rôle et par niveau d'accès.
3. **Interface de recherche** — liste déroulante, page de résultats.
4. **Administration** — import CSV, export du journal, paramètres et logo, architecture.
5. **Tests** — table de cas « personne ne voit ce qu'il n'a pas le droit de voir » pour chaque type, e2e, axe-core,
   parcours réel (critère d'acceptation).
6. **Documentation et bilan** — `docs/phase-5.md`, `docs/search.md`.

## Décisions prises

| Question | Décision |
| -------- | -------- |
| Import CSV avec lignes invalides | **Aperçu puis tout ou rien** |
| Recherche pour les visiteurs | **Oui, contenus publics seulement** |
| Logo dans les paramètres | **Fichier PNG/JPEG déposé** ; le logo des jetons reste la valeur par défaut ; pas de SVG |

## À confirmer

- Les résultats sont-ils classés par pertinence puis par date ? (proposé : oui)
- Le contenu des documents (texte des PDF) est **hors périmètre** : la recherche porte sur les noms, titres, descriptions
  et corps des actualités ; l'indexation du contenu est celle de l'Assistant documentaire (phase 7).
