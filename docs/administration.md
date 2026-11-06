# Administration du noyau (API)

Exigences : EF-06 (consultation), EF-60 et EF-61 (modules, voir `docs/modules.md`), EF-62 (utilisateurs), EF-63 (rôles).
Code : `apps/api/src/core/admin/`. Toutes les routes exigent une session, le jeton CSRF pour les modifications, et la
permission indiquée (vérifiée côté serveur, ES-03). Chaque action sensible est écrite au journal d'audit (EF-06).

## Utilisateurs — permission `core.users.manage`

| Route | Rôle | Audit |
| ----- | ---- | ----- |
| `GET /api/admin/users` | liste : `query` (matricule, courriel, nom, prénom), `department`, `role`, `active`, `page`, `pageSize` (≤ 100) | |
| `GET /api/admin/users/:id` | un utilisateur | |
| `POST /api/admin/users` | création ; mot de passe provisoire généré (20 caractères) ou fourni (≥ 12), **renvoyé une seule fois** ; le compte doit le changer à sa première connexion | `user.created` |
| `PATCH /api/admin/users/:id` | prénom, nom, courriel, direction, rôles, `active`, `unlock` | `user.updated`, `user.role_changed` (avant/après), `user.deactivated`, `user.activated`, `user.unlocked` |
| `POST /api/admin/users/:id/reset-password` | mot de passe oublié : nouveau mot de passe provisoire, sessions fermées, blocage levé | `user.password_reset` |
| `GET /api/admin/departments` | directions, pour l'affectation | |

Protections :

- Désactiver un compte **ferme ses sessions** et l'empêche de se connecter.
- Un administrateur **ne peut pas se désactiver, ni retirer son propre rôle d'administrateur** (pas d'auto-verrouillage),
  ni réinitialiser son propre mot de passe par cette route.
- Il **reste toujours au moins un administrateur actif** (409 sinon), même si l'acteur n'est pas lui-même administrateur.
- Matricule et courriel uniques (409, courriel insensible à la casse). Les champs inconnus sont refusés.
- Les mots de passe (provisoires compris) n'apparaissent jamais dans le journal.

## Rôles et permissions — permission `core.roles.manage`

| Route | Rôle |
| ----- | ---- |
| `GET /api/admin/roles` | les quatre rôles, leurs permissions et leurs effectifs |
| `GET /api/admin/permissions` | permissions connues : celles du noyau et celles que déclarent les modules installés |
| `PUT /api/admin/roles/:code/permissions` | remplace les permissions d'un rôle ; `role.permissions_changed` (ajouts/retraits) |

Les quatre rôles de la section 2 sont fixes : on ajuste leurs permissions, on n'en crée pas d'autres. Une permission
inconnue est refusée, et **l'administrateur garde toujours les permissions du noyau**. L'effet est immédiat pour les
utilisateurs du rôle.

## Journal d'audit — permission `core.audit.read`

| Route | Rôle |
| ----- | ---- |
| `GET /api/admin/audit` | filtres `from`, `to`, `userId`, `action` ; plus récent d'abord ; pagination (≤ 100) |
| `GET /api/admin/audit/actions` | actions présentes, pour alimenter le filtre |

Aucune route n'écrit ni ne modifie le journal (écriture seule, déclencheur SQL). L'export CSV (EF-64) est prévu en phase 5.

## Interface (apps/web/src/modules/admin)

Page du module « Administration », chargée à la demande (`/admin`, sous-routes `/admin/utilisateurs`, `/admin/roles`,
`/admin/journal`) :

- **Modules** : reprend la maquette (architecture de la plateforme, modules installés avec version et « Visible par »,
  interrupteur « Activé », « Configurer » pour les rôles destinataires, carte « Rôles et accès »). Activer ou désactiver
  un module recharge le menu aussitôt, sans recharger la page. Les modules du noyau et les emplacements « bientôt
  disponible » sont verrouillés, avec la raison annoncée aux lecteurs d'écran.
- **Utilisateurs** : tableau avec recherche, filtres (rôle, état) et pagination par 25 ; création ; modification,
  désactivation (case « Compte actif »), déblocage ; réinitialisation du mot de passe en deux temps, le mot de passe
  provisoire n'étant affiché qu'une fois (avec un bouton « Copier »).
- **Rôles et accès** : permissions groupées par module, enregistrement par rôle ; les permissions du noyau de
  l'administrateur sont verrouillées.
- **Journal d'audit** : filtres par action et par dates, actions traduites en français, détails dépliables.

Formulaires accessibles (étiquettes visibles, erreurs reliées aux champs, focus placé sur le titre du panneau ouvert),
états dits en toutes lettres (jamais par la seule couleur), tableaux défilant dans leur cadre sur téléphone.

## Reste à faire

- Import CSV des utilisateurs (EF-62, phase 5) ; export CSV du journal (EF-64, phase 5).
- Gestion des directions (ajout, renommage) avec les espaces documentaires (EF-30, phase 3).
