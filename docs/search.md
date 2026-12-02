# Recherche globale (EF-04)

La barre du haut cherche dans les actualités, les documents, les outils et les applications, **limitée à ce que
l'utilisateur a le droit de voir**. Un visiteur non connecté (AD-11) peut chercher : il ne trouve que le public.

## Principe : le noyau orchestre, chaque module décide

Le noyau ne connaît aucun module (EM-01) et ne lit jamais leurs tables. Chaque module inscrit un **fournisseur de
recherche** (`SearchRegistry.register`, contrat du noyau 1.4.0) ; le noyau interroge les fournisseurs des modules
**actifs** dont l'utilisateur est destinataire et qui détiennent le droit de lecture déclaré, puis groupe les résultats.

| Type | Module | Ce qui est cherché | Ce qui est montré |
| ---- | ------ | ------------------ | ----------------- |
| `news` | Actualités | titre et texte | publications publiées, date échue, non expirées — rien d'autre, ni brouillon ni « soumise », même à leur auteur |
| `documents` | Partage de données | nom du fichier | règle d'accès des listes (`visibleAnywhereWhere`) : niveau Ministère, Direction, Restreint ; jamais un fichier sans version saine, en corbeille ou d'un espace inactif |
| `tools` | Outils | nom et description | outils actifs ayant au moins une version saine |
| `applications` | Applications | nom, description, service | fiches visibles |

Le contenu des fichiers (texte des PDF) n'est **pas** indexé : c'est le rôle de l'Assistant documentaire (phase 7).

## Comment la correspondance et les droits sont séparés

1. **Correspondance** (`core/search/text-match.ts`) : une requête SQL renvoie au plus 300 identifiants dont les champs
   contiennent tous les mots, sans tenir compte de la casse ni des accents (`unaccent`). Le texte saisi est toujours
   un paramètre, jamais du SQL ; les jokers (`%`, `_`, `\`) sont neutralisés ; les noms de tables et de colonnes sont
   écrits par le module et validés.
2. **Droits** : le module relit ces identifiants avec **les mêmes filtres que ses listes**. Un identifiant trouvé par
   la correspondance mais interdit par les droits n'apparaît donc jamais, et le total ne le compte pas.

Résultats classés : titre qui contient le premier mot d'abord, puis le plus récent.

## Route

`GET /api/search?q=&type=&page=` — ouverte à la lecture libre.

- `q` : 2 à 100 caractères, au plus 6 mots (400 sinon).
- sans `type` : jusqu'à 5 résultats par groupe ; avec `type` : tout un groupe, par pages de 25.
- réponse : `{ query, page, pageSize, total, groups: [{ type, label, total, hits: [{ id, title, excerpt, link, date?, meta? }], unavailable? }] }`.
- un fournisseur en panne marque son groupe `unavailable` sans empêcher les autres de répondre.
- un module désactivé (ou dont l'agent n'est pas destinataire) disparaît des résultats sans redémarrage (EM-02).

## Ajouter la recherche à un nouveau module

Inscrire un fournisseur dans `onModuleInit` :

```ts
registry.register('mon-module', 'mon-type', {
  label: 'Mon module',
  order: 50,
  permission: 'mon-module.read',
  search: (request, viewer) => /* appliquer les droits de viewer, renvoyer { hits, total } */,
});
```

Règle : **le fournisseur applique les droits du module à partir de `viewer`** ; le test de droits du noyau
(`core/search/search.integration.test.ts`) doit couvrir le nouveau type.

## Interface

La barre du haut envoie vers `/recherche?q=…` (Entrée). La page groupe les résultats par type, propose « Voir tous les
résultats » par groupe et pagine un type précis. Pas de liste déroulante instantanée : une seule action claire, au clavier
et au lecteur d'écran.
