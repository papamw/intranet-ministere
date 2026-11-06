# Modèle de données du noyau (phase 1)

Source de vérité : `apps/api/prisma/schema/` (`base.prisma`, `core.prisma` ; les tables d'un module dans `modules/<id>.prisma`) ; migrations dans `apps/api/prisma/migrations/`.
Conventions (AD-02, AD-03) : noms en anglais, tables en `snake_case`, UUID, `created_at` / `updated_at`
en `timestamptz`, tables d'un module préfixées de son nom (elles arrivent avec le module).

## Schéma

```mermaid
erDiagram
  departments ||--o{ users : "regroupe"
  users ||--o{ user_roles : ""
  roles ||--o{ user_roles : ""
  roles ||--o{ role_permissions : "accorde"
  roles ||--o{ module_roles : ""
  modules ||--o{ module_roles : "visible par"
  users ||--o{ sessions : ""
  users ||--o{ audit_log : "trace"
  settings
  jobs
```

## Tables

| Table              | Rôle                                                                                       | Exigences            |
| ------------------ | ------------------------------------------------------------------------------------------ | -------------------- |
| `departments`      | Directions du ministère                                                                    | EF-30                |
| `users`            | Comptes : matricule, courriel, mot de passe haché (argon2id), actif, blocage après échecs   | EF-01, EF-02, EF-62, ES-01 |
| `roles`            | `agent`, `contributor`, `editor`, `admin`                                                  | EF-63, section 2     |
| `user_roles`       | Rôles d'un utilisateur (ils s'additionnent)                                                | section 2            |
| `role_permissions` | Permissions nommées `<module>.<action>` accordées à un rôle                                | AD-06                |
| `sessions`         | Sessions serveur ; seule l'empreinte SHA-256 du jeton est stockée                          | EF-01, ES-02, AD-07  |
| `modules`          | Modules inscrits au démarrage depuis leur manifeste (rangée, ordre, activation, noyau)     | EF-03, EF-60, EF-61  |
| `module_roles`     | Rôles destinataires d'un module (« Visible par »)                                          | EF-60                |
| `audit_log`        | Journal d'audit en écriture seule                                                          | EF-06, ES-09         |
| `settings`         | Paramètres du noyau (clé / valeur JSON)                                                    | EF-65                |
| `notifications`    | Une ligne par destinataire : type, contenu, lien, lue le                                   | EF-05                |
| `jobs`             | File de tâches de fond durable (`FOR UPDATE SKIP LOCKED`)                                  | AD-05                |

## Garanties portées par la base

- **Journal d'audit en écriture seule** : un déclencheur SQL refuse `UPDATE`, `DELETE` et `TRUNCATE`, quel que soit
  le compte. En phase 6, le compte applicatif perdra aussi ces droits (seconde barrière).
- Un utilisateur qui a des traces d'audit **ne peut pas être supprimé** (on le désactive).
- Une direction ou un rôle encore utilisés **ne peuvent pas être supprimés**.
- Supprimer un utilisateur supprime ses sessions et ses liens de rôles ; supprimer un module supprime ses rôles destinataires.
- Courriel, matricule, code de rôle, code de module et jeton de session sont **uniques**.

## Données de référence (seed, idempotent)

`npm run db:seed -w @intranet/api` insère les 4 rôles, les permissions du noyau (`core.*`, toutes réservées à `admin`),
5 directions de départ et les paramètres par défaut. Un paramètre déjà modifié n'est jamais écrasé.
Les modules, eux, s'inscrivent au démarrage depuis leur manifeste (pas de seed).

À confirmer par la DSSI : liste des directions, types de fichiers autorisés par défaut.

## Ajoutée en phase 2

`notifications` (migration `notifications`), voir `docs/jobs-notifications.md` ; `categories` (migration `categories`, table partagée : `kind`, `name`, `sort_order`, `numbered`).

Tables du module Actualités (migration `news_module`) : `news_posts`, `news_counters`, `news_events` — voir `docs/news-api.md`.

## Tables à venir avec leur module

| Phase | Tables                                                                                  |
| ----- | --------------------------------------------------------------------------------------- |
| 2     | `categories`, `news_posts`, `events`, `notifications`                                    |
| 3     | `spaces`, `folders`, `files`, `file_access`                                              |
| 4     | `tools`, `tool_versions`, `tool_requests`, `applications`, `usage_counters`              |
| 7     | `assistant_collections`, `assistant_documents`, `assistant_passages` (pgvector), `assistant_conversations`, `assistant_messages`, `assistant_feedback` |

## Travailler avec la base

```bash
# Base jetable pour les tests d'intégration
docker run -d --name pg-intranet-test -e POSTGRES_USER=intranet -e POSTGRES_PASSWORD=dev \
  -e POSTGRES_DB=intranet_test -p 127.0.0.1:55432:5432 postgres:16-alpine
export TEST_DATABASE_URL=postgresql://intranet:dev@127.0.0.1:55432/intranet_test
npm test -w @intranet/api          # applique les migrations, puis exécute les tests

# Nouvelle migration après modification du schéma
DATABASE_URL=... npm run db:migrate -w @intranet/api -- --name <nom>
```

Sans `TEST_DATABASE_URL`, les tests d'intégration de la base sont ignorés (avec un avertissement) ; l'intégration
continue les exécute toujours.
