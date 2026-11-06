# Décisions d'architecture

Complète la section 3 du cahier des charges. Décisions prises avant la phase 1 ; à réviser seulement par une décision écrite.

## AD-01 — Monolithe modulaire

Un seul déploiement : noyau commun + modules. Un module dépend du noyau, jamais d'un autre module ; le noyau ne cite aucun module (EM-01). Les modules communiquent par le bus d'événements du noyau.

## AD-02 — Langue du code et de la base : anglais

Tables, colonnes, routes API, identifiants de modules et permissions sont en anglais (`users`, `documents`, `news_posts`, `documents.upload`). L'interface et les messages visibles restent en français. La section 7 du cahier des charges autorise ce choix s'il est appliqué partout ; il est cohérent avec le `CLAUDE.md`.

Correspondance : `utilisateurs`→`users`, `directions`→`departments`, `roles`→`roles`, `publications`→`news_posts`, `espaces`→`spaces`, `dossiers`→`folders`, `fichiers`→`files`, `outils`→`tools`, `versions_outil`→`tool_versions`, `demandes_outil`→`tool_requests`, `applications`→`applications`, `evenements`→`events`, `journal_audit`→`audit_log`, `parametres`→`settings`, `compteurs_usage`→`usage_counters`.

## AD-03 — Une base, tables préfixées par module

Un seul schéma PostgreSQL. Les tables d'un module portent son préfixe (`assistant_*`, `news_*`…), celles du noyau n'en ont pas. Chaque module a ses migrations ; la désactivation conserve les données. Un seul schéma garde Prisma simple.

**Références vers le noyau** : une table de module désigne un utilisateur ou une catégorie par un simple identifiant, sans relation Prisma ni clé étrangère. Prisma exige un champ inverse dans le modèle du noyau, qui citerait alors le module et briserait EM-01 (et l'ablation). Le service du module vérifie l'existence (catégorie connue) et refuse les suppressions qui casseraient une référence.

## AD-04 — Découverte des modules à l'exécution (réalisé : `docs/modules.md`)

Au démarrage, le noyau parcourt `src/modules/*/manifest.ts`, valide chaque manifeste (version minimale du noyau comprise) et l'inscrit dans la table `modules`. `npm run new:module <nom>` suffit donc à ajouter un module, et supprimer le dossier le retire (test d'ablation, EM-03). Un module absent du code mais présent en base est marqué indisponible, sans perte de données.

## AD-05 — Tâches de fond : file durable dans PostgreSQL, sans service en plus

Analyse antivirus, indexation de l'assistant, purge de la corbeille et archivage des annonces passent par une interface `JobQueue` du noyau, adossée à une table `jobs` (réservation par `FOR UPDATE SKIP LOCKED`, nouvelles tentatives, état visible). Un exécuteur tourne dans le processus de l'API au départ. Les tâches survivent à un redémarrage, et un exécuteur séparé pourra être ajouté plus tard sans modifier les modules. Aucune file de messages externe (Redis…) à administrer.

## AD-06 — Droits : permissions nommées, vérifiées côté serveur

Permissions `<module>.<action>`, rattachées aux rôles par défaut par le manifeste. Garde NestJS sur chaque route ; contrôle à chaque lecture et téléchargement de fichier. Les rôles sont additifs (section 2).

## AD-07 — Sessions par cookie, pas de JWT dans le navigateur

Sessions stockées côté serveur (table `sessions`), cookie `HttpOnly`/`Secure`/`SameSite=Lax`, protection CSRF, expiration après 30 minutes d'inactivité. Interface `AuthProvider` : comptes locaux (argon2id) en version 1, OIDC/LDAP ensuite, sans toucher aux modules.

## AD-08 — Fichiers derrière `StorageService`

Volume disque au départ ; stockage compatible S3 possible ensuite. Nom de stockage aléatoire, SHA-256 calculé par le serveur, disponibilité après analyse antivirus.

## AD-09 — Contrat API

REST JSON sous `/api`, documentation OpenAPI générée, validation de toute entrée par schéma. Les types et schémas partagés vivent dans `packages/shared`. Les contrats du noyau (manifeste, `SearchProvider`, événements) sont versionnés (EM-06).

## AD-10 — Assistant IA isolé

Interfaces `LlmProvider` et `EmbeddingProvider`, index vectoriel pgvector dans la même base, serveur d'inférence sur le réseau interne uniquement. L'arrêt de ce serveur n'affecte que le module (ENF-12). La base PostgreSQL utilisera une image avec pgvector à partir de la phase 7.
