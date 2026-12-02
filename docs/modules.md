# Mécanisme de modules (phase 1)

Exigences : EF-03, EF-60, EF-61, EM-01 à EM-07 ; décisions AD-01, AD-03, AD-04.
Code : `apps/api/src/core/modules/`. Un module vit dans `apps/api/src/modules/<id>/` (et `apps/web/src/modules/<id>/`).

## Ajouter un module (EM-04)

```bash
npm run new:module <id> "Nom affiché"      # ex. npm run new:module reunions "Réunions"
```

Le générateur crée, sans toucher au noyau :

| Fichier                                           | Rôle                                                           |
| ------------------------------------------------- | -------------------------------------------------------------- |
| `apps/api/src/modules/<id>/manifest.ts`           | le manifeste (identité, rangée d'onglet, droits)               |
| `apps/api/src/modules/<id>/module.ts`             | module NestJS (export par défaut) ; ses routes sont sous `/api/<id>/` |
| `apps/api/src/modules/<id>/<id>.controller.ts`    | une route d'exemple protégée par `<id>.read`                   |
| `apps/api/src/modules/<id>/<id>.controller.test.ts` | test unitaire                                                |
| `apps/api/src/modules/<id>/README.md`             | rôle, droits, tables, événements, paramètres (EM-07)           |
| `apps/api/prisma/schema/modules/<id>.prisma`      | tables du module, préfixées `<id>_`                            |
| `apps/web/src/modules/<id>/page.tsx`              | page chargée à la demande                                      |

Au prochain démarrage de l'API, le module s'inscrit seul dans la table `modules`, reçoit ses permissions par défaut et
apparaît dans le menu et dans l'administration. Pour retirer un module : supprimer ses dossiers (ses données restent).

## Le manifeste

Défini et validé par `core/modules/manifest.ts` (schéma strict : tout champ inconnu est refusé).

| Champ            | Rôle                                                                                      |
| ---------------- | ----------------------------------------------------------------------------------------- |
| `id`             | préfixe des routes, permissions et tables ; doit être le nom du dossier ; `auth`, `menu`, `health`, `core` réservés |
| `name`, `description`, `version` | affichage dans l'administration (EF-60)                                    |
| `minCoreVersion` | version minimale du noyau ; le démarrage échoue si elle n'est pas satisfaite (EM-06)      |
| `route`, `row`, `order` | page de l'interface, rangée d'onglet (`main` bas, `complementary` haut), ordre      |
| `core`           | module du noyau : ne peut pas être désactivé (EF-61)                                      |
| `comingSoon`     | emplacement « bientôt disponible » : visible, désactivé, sans code                        |
| `defaultEnabled`, `defaultRoles` | état et rôles destinataires à l'installation (vide = tous)                 |
| `permissions`    | `<id>.<action>` → rôles qui la reçoivent par défaut                                        |
| `auditActions`   | actions que le module écrit au journal                                                    |
| `dependencies`   | uniquement `core` : un module ne dépend que du noyau                                      |

Les points d'extension **notifications** (`notificationTypes`) et **blocs d'accueil** (`homeBlocks`) sont portés par le
manifeste depuis le contrat 1.1.0 (phase 2) ; recherche et paramètres seront ajoutés avec les phases qui les utilisent.

## Fonctionnement

1. **Découverte** (`discovery.ts`) : au démarrage, parcours de `modules/*` ; chaque manifeste est chargé et validé.
   Le noyau ne cite aucun module par son nom.
2. **Inscription** (`registry.service.ts`) : création ou mise à jour de la ligne `modules`. Une ligne existante garde son
   activation et ses rôles destinataires (choix de l'administrateur). Les permissions par défaut ne sont accordées
   qu'une fois par permission : un retrait fait ensuite par l'administrateur est respecté. Un module dont le dossier a
   disparu passe à `installed = false` : il est indisponible, ses données restent.
3. **Menu** (`GET /api/menu`, EF-03) : modules installés et activés dont l'utilisateur est destinataire ; les
   emplacements « bientôt disponible » restent affichés, désactivés. L'administrateur voit tout.
4. **Administration** (`GET /api/admin/modules`, `PATCH /api/admin/modules/:id`, permission `core.modules.manage`) :
   activer, désactiver, changer les rôles destinataires. Effet immédiat, sans redémarrage ; chaque action est auditée.
5. **Garde « module activé »** : un module désactivé répond 404 sur toutes ses routes, y compris à un administrateur
   et avant tout contrôle de droits (EM-02). Ordre des gardes : session → module activé → CSRF → permissions.

## Contrôles automatiques

| Exigence | Contrôle                                                                                                           |
| -------- | ------------------------------------------------------------------------------------------------------------------ |
| EM-01    | `npm run check:modules` (dependency-cruiser, dans `npm run lint` et la CI) ; `modularity.test.ts` prouve que la règle échoue sur une violation |
| EM-02    | suite de contrat : routes 404 une fois désactivé, onglet retiré du menu, réactivation, ligne de données conservée    |
| EM-03    | test d'ablation : l'application démarre et fonctionne sans chacun des modules (retrait simulé à la découverte ; EM-01 garantit qu'aucun autre code ne les cite) |
| EM-04    | la suite de contrat génère un module avec `new:module`, vérifie qu'il s'inscrit, apparaît au menu, disparaît quand on le désactive, puis le supprime |
| EM-05    | `module-contract.integration.test.ts` : manifeste valide, README, permissions préfixées, routes sous `/api/<id>/` et protégées par une permission déclarée, tables préfixées, 200/403/404 selon les droits |
| EM-06    | `CORE_VERSION` dans `core/modules/version.ts` ; refus au démarrage si la version majeure diffère ou si la version mineure est insuffisante |
| EM-07    | la suite de contrat exige un `README.md` dans chaque module                                                        |

## Modules livrés

`home` et `admin` (noyau) ; `news`, `documents`, `tools`, `applications` (pages vides du gabarit, fonctions en phases 2
à 4) ; `directory`, `support`, `rooms`, `training`, `assistant` (emplacements « bientôt disponible »).
Les permissions du tableau des droits de la section 2 déjà nommées : `news.publish`, `documents.upload`, `tools.manage`,
`applications.manage`.

## Reste à faire

- Interface : charger le menu depuis l'API après connexion, pages de module à la demande (`import.meta.glob`).
- Page Administration (liste des modules, interrupteurs, rôles destinataires) : consomme les routes ci-dessus.
- Journal d'audit : consultation et export (EF-64) ; événements entre modules (bus interne) à la première utilisation.
