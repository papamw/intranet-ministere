# Phase 6 — Finition et mise en service : bilan intermédiaire

**Statut : en cours.** Réalisé ci-dessous ; le reste dépend de décisions ou d'essais que seule la DSSI peut faire
(voir « Reste à faire »). Plan : `docs/phase-6-plan.md`. Branche `phase-6-finition`.

## Réalisé

| Partie | Contenu | Vérification |
| ------ | ------- | ------------ |
| Annuaire (module d'essai) | `GET /api/directory`, interface `/annuaire`, fournisseur de recherche ; droit `directory.read` (agents, jamais visiteurs) ; comptes actifs, prénom, nom, courriel, direction ; correspondance sans accents ni jokers ; **aucune modification du noyau** | tests d'intégration et d'interface ; ablation et menu (`modules.integration.test.ts`) ; axe-core à 1440 et 390 px |
| ES-08 limitation de débit | connexion, changement de mot de passe, recherche, import CSV, export du journal (`docs/security.md`) ; 429 + `Retry-After` ; une entrée de journal par dépassement | test du limiteur et dépassement réel sur la connexion |
| ES-07 en-têtes | HSTS, CSP complétée (`object-src`, `base-uri`, `form-action`) | `nginx -t` (syntaxe) ; HSTS ne joue que derrière HTTPS |
| ES-12 conteneurs | revue : API, migration et Nginx sans root ; seul Nginx publie un port | lecture du `Dockerfile` et du compose |
| ES-11 | `npm audit --audit-level=high` : 0 vulnérabilité élevée (35 faibles ou modérées) | exécuté |
| ENF-04 sauvegarde | `backup.sh` (base + fichiers + somme de contrôle + second support + rétention) ; `restore.sh` | **sauvegarde exécutée sur la pile Docker**, dump listé par `pg_restore` (64 tables), archive de fichiers lue |
| ENF-08 journaux | API et Nginx en JSON ; rotation par taille (Docker) | Nginx : syntaxe ; API : typecheck |
| ENF-09 couverture | `npm run test:coverage -w @intranet/api` ; seuil 70 % sur le noyau | **noyau : 93,7 % des lignes, 91,7 % des instructions, 86,6 % des branches** |
| EA-04 contrastes | 5,52:1 et 8,26:1 : conformes, sans ajustement | calcul (`docs/accessibilite.md`) |
| Documentation | `deploy/README.md` (sauvegarde, mise à jour, module, TLS), `docs/operations.md`, `docs/security.md`, `docs/accessibilite.md`, `docs/recette.md` (grille des 43 EF obligatoires) | relecture |

Suites : 415 tests d'intégration de l'API (3 ignorés), 147 tests de l'interface, 166 parcours Playwright (10 ignorés),
lint, dépendances entre modules et typecheck sans erreur.

Correction au passage : le test de téléchargement d'un outil lisait le compteur avant son écriture (course, test seul).

## Écarts et points d'attention

- **Annuaire** : « fonction » et téléphone n'existent pas dans le modèle de comptes ; non affichés (à ajouter si voulu).
- **Rotation des journaux** : par taille (8 × 20 Mo par conteneur), pas « hebdomadaire » comme l'écrit ENF-08.
- **Limiteur** : compteurs en mémoire d'une seule instance d'API.
- **ES-09** : la conservation du journal d'audit ≥ 12 mois n'a pas été vérifiée (aucune purge n'a été cherchée dans le code).

## Reste à faire

**Par moi, à la demande :**
- Test de charge reproductible (ENF-01, ENF-02) : 100 connexions simultanées, p95 < 300 ms, recherche < 1 s.
- Vérifier qu'aucune purge n'efface le journal avant 12 mois (ES-09) ; contrôle des secrets hors dépôt (ES-10).
- Audit axe-core sur les pages encore absentes de la liste (états d'erreur, formulaires ouverts).
- Mesurer l'installation sur un serveur vierge (ENF-10) et la compléter.
- Guide de l'agent d'une page.

**Par la DSSI :**
- **Rejouer la restauration complète** (`restore.sh` n'a pas été exécuté : il supprime des données ; voir
  `docs/operations.md`).
- Parcours clavier et NVDA (`docs/accessibilite.md`), essai sur téléphone réel.
- Fournir domaine et certificat TLS ; trancher : source des signatures ClamAV, comptes locaux ou annuaire AD/LDAP,
  second support de sauvegarde, seuils de limitation, champs de l'annuaire.
- Test d'intrusion ou audit de configuration ; dérouler `docs/recette.md` et signer.
