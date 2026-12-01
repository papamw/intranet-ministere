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
| ENF-04 sauvegarde | `backup.sh` (base + fichiers + somme de contrôle + second support + rétention) ; `restore.sh` ; test automatisé `test-restore.sh` | **sauvegarde exécutée sur la pile Docker**, dump listé par `pg_restore` (64 tables), archive de fichiers lue ; **restauration complète réussie le 25/11/2026** sur une pile jetable (base, fichier déposé et API revenus), sur un poste de développement |
| ENF-08 journaux | API et Nginx en JSON ; rotation par taille (Docker) | Nginx : syntaxe ; API : typecheck |
| ENF-09 couverture | `npm run test:coverage -w @intranet/api` ; seuil 70 % sur le noyau | **noyau : 93,7 % des lignes, 91,7 % des instructions, 86,6 % des branches** |
| EA-04 contrastes | 5,52:1 et 8,26:1 : conformes, sans ajustement | calcul (`docs/accessibilite.md`) |
| ENF-01, ENF-02 charge | `scripts/load-test.mjs` (sans dépendance) : 100 agents simultanés, 10 pages chacun (8 appels par page) sur la pile Docker réelle | **p95 : 66 à 98 ms** pour l'API (seuil 300 ms), recherche p95 98 ms (seuil 1 s), connexion p95 120 ms, 0 erreur. Poste de développement (12 CPU, 8 Go), **base presque vide** : à refaire sur le serveur de préproduction avec des données réelles |
| ES-09, ES-10 | journal d'audit : écriture seule par déclencheur PostgreSQL, aucune purge dans le code ; `.env` ignoré par git, seules des valeurs de test sont versionnées ; l'API refuse en production une `SESSION_SECRET` d'exemple (nouveau, testé) | lecture du code, test de configuration |
| ENF-10 installation | clone neuf de la branche, procédure de `deploy/README.md` suivie à la lettre (`.env`, `up -d --build`, premier administrateur) | **26 s** jusqu'à une page servie et un administrateur créé, **avec le cache Docker déjà chaud** ; sans cache, ajouter le téléchargement des images et `npm ci` (quelques minutes). **Non mesuré sur un serveur réellement vierge** : à chronométrer par la DSSI (objectif : moins d'une heure) |
| Parcours réel Docker | `npm run test:fullstack` (Nginx, API, PostgreSQL, Playwright) : menu, parcours des phases 1 à 5, Salles et Formations | **18 réussis sur 18** |
| Mise en service | HTTPS (Nginx 8443, redirection 80, `docker-compose.tls.yml`), antivirus hors ligne (`clamav-import.sh`), contrôle préalable (`preflight.sh`), guide pas à pas `docs/mise-en-service.md` | **vérifié** sur une pile Docker réelle : HTTPS avec certificat auto-signé, cookie Secure, HSTS, redirection ; import de signatures dans un volume vide puis détection EICAR ; `preflight.sh` sans point bloquant |
| Documentation | `deploy/README.md` (sauvegarde, mise à jour, module, TLS), `docs/operations.md`, `docs/security.md`, `docs/accessibilite.md`, `docs/recette.md` (grille des 43 EF obligatoires), `docs/guide-agent.md` (guide de l'agent, une page ; coordonnées du support à renseigner) | relecture |

Suites (01/12/2026, avec le module Statistiques) : 510 tests de l'API (3 ignorés), 187 tests de l'interface,
228 parcours Playwright (12 ignorés), parcours réel Docker 18 sur 18, typecheck et dépendances entre modules sans erreur.

Correction au passage : le test de téléchargement d'un outil lisait le compteur avant son écriture (course, test seul).

## Enseignements du test de charge

- **Saturation** (100 agents sans temps de lecture, 250 requêtes/s en continu) : latence médiane ~430 ms. C'est le débit d'une seule instance d'API, pas un défaut de requête ; un agent réel lit entre deux pages.
- **Arrivée simultanée** (100 connexions à la même milliseconde) : connexion à ~1,7 s (hachage argon2 volontairement coûteux) et latences de 600 ms le temps que l'afflux passe. Acceptable ; à surveiller au pic du matin.
- Le test a révélé que la limite de recherche par adresse (60/min) aurait bloqué un site entier derrière une seule adresse : **la recherche est désormais limitée par compte** (par adresse seulement pour un visiteur), et le changement de mot de passe est lui aussi limité par compte (le parcours réel a montré que 10 par adresse bloquait des changements de mot de passe provisoire en série), et la limite de connexion par adresse est passée de 20 à 200 / 15 min (le blocage par compte, 5 échecs, protège les comptes).
- Tous les agents virtuels partagent un compte : l'API est lancée avec `RATE_LIMIT_FACTOR=100` pour ce test (variable relayée par le compose).

Au passage, l'essai d'installation avec le fichier `.env.example` non modifié a montré le garde-fou ES-10 en action : l'API refuse de démarrer avec la clé de session d'exemple et le journal dit pourquoi.

## Écarts et points d'attention

- **Annuaire** : « fonction » et téléphone n'existent pas dans le modèle de comptes ; non affichés (à ajouter si voulu).
- **Rotation des journaux** : par taille (8 × 20 Mo par conteneur), pas « hebdomadaire » comme l'écrit ENF-08.
- **Limiteur** : compteurs en mémoire d'une seule instance d'API.

## Reste à faire

**Fait depuis le bilan :** audits axe-core des formulaires ouverts (outils, applications), de l'import CSV en erreur et
d'une page en erreur serveur ; parcours réel (`fullstack.spec.ts`) d'une pièce jointe d'actualité, d'une version d'outil
et d'un import CSV par l'interface ; installation en une commande (`deploy/scripts/install.sh`, voir `deploy/README.md`).

**Modules complémentaires** (`docs/specifications-modules-complementaires.md`) : Support réalisé ; Salles et Formations
réalisés pour les priorités M (`docs/rooms.md`, `docs/training.md`). Les priorités S et C restent à faire.
Module **Statistiques** ajouté ensuite à la demande du porteur du projet (`docs/statistics.md`).

**Par la DSSI :**
- **Rejouer la restauration sur le serveur cible** avant la mise en production (`deploy/scripts/test-restore.sh`, voir
  `docs/operations.md`), puis chaque trimestre (ENF-04).
- Parcours clavier et NVDA (`docs/accessibilite.md`), essai sur téléphone réel.
- Fournir domaine et certificat TLS ; trancher : source des signatures ClamAV, comptes locaux ou annuaire AD/LDAP,
  second support de sauvegarde, seuils de limitation, champs de l'annuaire.
- Test d'intrusion ou audit de configuration ; dérouler `docs/recette.md` et signer.
