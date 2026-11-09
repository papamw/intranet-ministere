# Authentification et autorisation (phase 1)

Exigences couvertes : EF-01, EF-02, EF-07, ES-01, ES-02, ES-03, ES-09 (décisions AD-06 et AD-07).
Code : `apps/api/src/core/auth/`. Tests : `auth.integration.test.ts` (26 cas, sur PostgreSQL).

## Routes

| Route                          | Accès               | Rôle                                                                    |
| ------------------------------ | ------------------- | ----------------------------------------------------------------------- |
| `POST /api/auth/login`         | public              | `{ identifier, password }` → profil + jeton CSRF, cookie de session     |
| `POST /api/auth/logout`        | session + CSRF      | ferme la session, efface le cookie (204)                                |
| `GET /api/auth/me`             | session             | profil (EF-07), rôles, permissions, jeton CSRF                          |
| `POST /api/auth/change-password` | session + CSRF    | `{ currentPassword, newPassword }` (204)                                |
| `GET /api/health`              | public              | contrôle de santé                                                       |

L'identifiant est le matricule ou le courriel (casse ignorée). Toute autre route exige une session : le garde est
global, une route publique doit être marquée `@Public()` (ES-03).

**Lecture libre (AD-11).** Une route de lecture (GET) marquée `@OpenRead()` est servie sans session avec les droits du
rôle `visitor` (« Visiteur (non connecté) »), et avec ceux de l'agent quand une session existe. Le visiteur ne reçoit
que des permissions `*.read`, l'administrateur les règle sur la page Rôles ; aucun compte ne porte ce rôle. Un
visiteur à qui manque un droit reçoit **401** (l'interface lui propose « Se connecter »). Routes ouvertes : menu,
accueil, lecture des actualités publiées, espaces et documents de niveau « Ministère ». Côté interface,
l'intranet se parcourt sans connexion ; la cloche et le profil sont remplacés par « Se connecter » ; une session
expirée renvoie à la connexion avec un message, d'où l'on peut « Continuer sans se connecter ».

## Mots de passe (ES-01)

- Hachés en **argon2id** (19 Mio, 2 itérations) ; 12 caractères minimum, 128 maximum.
- **Blocage 15 minutes après 5 échecs en 15 minutes** ; les échecs sont comptés dans le journal d'audit, donc la
  fenêtre est exacte. Un mauvais « mot de passe actuel » au changement compte aussi comme un échec.
- Même réponse (401) pour identifiant inconnu, mauvais mot de passe, compte bloqué ou désactivé, avec un temps de
  calcul équivalent (pas d'énumération de comptes). L'identifiant saisi n'est jamais journalisé.

## Sessions (EF-01, ES-02, AD-07)

- Cookie `intranet_sid` : `HttpOnly`, `SameSite=Lax`, `Secure` (voir ci-dessous), cookie de session.
- Le jeton (32 octets aléatoires) n'est jamais stocké : la base ne garde que son SHA-256.
- Expiration après **30 minutes d'inactivité** (paramètre `session.idle_minutes`) et au plus **12 heures** au total
  (`SESSION_MAX_HOURS`). Un compte désactivé perd ses sessions à la requête suivante.
- Régénération à chaque connexion ; un changement de mot de passe ferme les autres sessions.

## CSRF (ES-02)

Toute requête qui modifie des données (hors `GET`/`HEAD`/`OPTIONS`) :

1. si `Origin` est présent, il doit correspondre à l'hôte (ou à `ALLOWED_ORIGINS`) ;
2. si l'utilisateur est connecté, l'en-tête `X-CSRF-Token` doit contenir le jeton renvoyé par `login` / `me`
   (HMAC de la session avec `SESSION_SECRET`).

## Mot de passe provisoire (EF-02)

Un compte créé avec `mustChangePassword` ne peut appeler que `me`, `logout` et `change-password` ; le reste répond
`403` avec `code: "PASSWORD_CHANGE_REQUIRED"`. La réinitialisation par l'administrateur s'ajoutera avec la gestion
des utilisateurs (EF-62).

## Droits (AD-06)

`@RequirePermission('<module>.<action>')` sur un contrôleur ou une route ; les permissions d'un utilisateur sont
l'union de celles de ses rôles (table `role_permissions`). Vérification côté serveur uniquement.

## Journal d'audit

Actions écrites : `auth.login`, `auth.login_failed`, `auth.login_blocked`, `auth.account_locked`, `auth.logout`,
`auth.password_changed`, `user.created`. `AuditService` retire tout champ dont le nom évoque un mot de passe, un jeton,
un secret ou un hachage avant l'écriture (ES-09).

## Configuration

| Variable          | Rôle                                                                             | Défaut                    |
| ----------------- | -------------------------------------------------------------------------------- | ------------------------- |
| `SESSION_SECRET`  | clé de signature des jetons CSRF, 32 caractères minimum (obligatoire en production) | valeur de dev hors production |
| `COOKIE_SECURE`   | cookie `Secure` (exige HTTPS)                                                    | `true` en production      |
| `SESSION_MAX_HOURS` | durée absolue maximale d'une session                                           | `12`                      |
| `ALLOWED_ORIGINS` | origines supplémentaires autorisées, séparées par des virgules                   | aucune                    |

## Interface (apps/web)

| Élément | Fichier | Rôle |
| ------- | ------- | ---- |
| Client API | `core/api/client.ts` | `fetch` avec cookie, jeton CSRF joint aux requêtes qui modifient des données, erreurs typées (`ApiError`), alerte de session expirée |
| Contexte | `core/auth/AuthContext.tsx` | état `loading` / `anonymous` / `authenticated`, `login`, `logout`, `changePassword` |
| Garde | `core/auth/RequireAuth.tsx` | sans session → `/connexion` ; mot de passe provisoire → `/mot-de-passe` (le serveur applique les mêmes règles) |
| Pages | `LoginPage.tsx`, `ChangePasswordPage.tsx` | formulaires accessibles : étiquettes visibles, erreurs annoncées (`role="alert"`), cibles de 44 px, clavier seul |
| Menu | `core/nav/useMenu.ts`, `ModuleRoutes.tsx` | onglets construits depuis `GET /api/menu` ; une route par module activé ; page de module chargée à la demande (`src/modules/<id>/page.tsx`) |
| Profil | `core/layout/UserMenu.tsx` | « Prénom NOM », rôle · direction, changement de mot de passe, déconnexion (EF-07) |
| Textes | `i18n/fr.ts` | textes français isolés (ENF-07) |

Une session expirée (401 sur une requête authentifiée) ramène à la connexion avec un message.

## Tests de l'interface

- `npm test` : client API, parcours de connexion, mot de passe provisoire, menu, déconnexion (API simulée).
- `npm run test:e2e` et `npm run test:a11y` : Playwright avec l'API simulée (`e2e/fixtures.ts`), axe-core compris sur les pages de connexion.
- `npm run test:fullstack` : crée une pile Docker jetable (Nginx, API, PostgreSQL), un administrateur, puis déroule le
  parcours réel (connexion, changement du mot de passe provisoire, menu venu de l'API, désactivation d'un module sans
  redémarrage, déconnexion). Il a déjà trouvé un défaut que les tests simulés ne voyaient pas : Nginx doit transmettre
  l'en-tête `Host` avec son port (`$http_host`), sinon le contrôle `Origin` refuse les connexions sur un port non standard.

## Reste à faire

- Gestion des utilisateurs, réinitialisation par l'administrateur, import CSV (EF-62) ; gestion des rôles (EF-63).
- Limitation de débit par IP (ES-08, phase 6) ; purge des sessions expirées (tâche de fond).
- Page Administration (modules, rôles, utilisateurs) et page d'accueil réelle.
