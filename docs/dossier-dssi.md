# Dossier DSSI : validation de la phase 6

Ce que la DSSI doit fournir, vérifier et décider pour signer la recette (section 10 du cahier des charges) et ouvrir
l'intranet. La phase 7 (Assistant documentaire) ne commence qu'après cette validation.

Détail des procédures : [mise-en-service.md](mise-en-service.md). Grille à remplir : [recette.md](recette.md).

## État au 16/12/2026

Le code de la phase 6 est terminé. Les essais ci-dessous ont été faits **sur un poste de développement** ; ils ne
remplacent pas ceux du serveur cible.

| Essai | Résultat | À refaire sur le serveur |
| ----- | -------- | ------------------------ |
| Tests de l'API et de l'interface | 510 (3 ignorés) et 187 réussis | non |
| Parcours navigateur et accessibilité automatique (axe-core) | 89 et 139 réussis | non |
| Parcours réel sur la pile Docker | 18 sur 18 | non |
| Installation depuis un clone neuf du dépôt | 2 min 51 s | oui, serveur vierge (ENF-10) |
| Restauration d'une sauvegarde sur pile jetable | réussie (25/11/2026) | oui (ENF-04) |
| Charge : 100 agents, base presque vide | API p95 sous 100 ms, 0 erreur | oui, avec données réelles (ENF-01, ENF-02) |

## 1. À fournir

| # | Élément | Précision | Responsable | Fait |
| - | ------- | --------- | ----------- | :--: |
| F1 | Serveur Linux, Docker 24+, Compose 2.24+ | 4 Go de mémoire et 20 Go libres au départ | | ☐ |
| F2 | Nom de domaine interne | ex. `intranet.infra.gouv.sn` | | ☐ |
| F3 | Certificat TLS | `fullchain.pem` et `privkey.pem` | | ☐ |
| F4 | Second support de sauvegarde | partage monté ou disque externe | | ☐ |
| F5 | Poste connecté à Internet (signatures antivirus) | ou miroir ClamAV interne | | ☐ |
| F6 | Coordonnées du support | à inscrire dans [guide-agent.md](guide-agent.md) | | ☐ |
| F7 | Liste des agents (CSV), des directions et des espaces documentaires | import dans Administration > Utilisateurs | | ☐ |
| F8 | Responsables de la branche statistiques | Statistiques > Responsables | | ☐ |

## 2. À exécuter sur le serveur, dans l'ordre

Depuis la racine du dépôt. Après l'étape A2, toute commande `docker compose` de production prend les **deux** fichiers
`-f deploy/docker-compose.yml -f deploy/docker-compose.tls.yml` et `--env-file .env`.

| # | Action | Commande ou procédure | Résultat attendu | Fait |
| - | ------ | --------------------- | ---------------- | :--: |
| A1 | Installer, en chronométrant | `deploy/scripts/install.sh --admin <matricule> <courriel> <prénom> <nom> DSSI` | page servie, administrateur créé, moins d'une heure | ☐ |
| A2 | Activer HTTPS | [mise-en-service.md](mise-en-service.md), étape 2 | cadenas valide, le port 80 redirige | ☐ |
| A3 | Importer les signatures antivirus | `deploy/scripts/clamav-import.sh <dossier>` (étape 3), puis chaque semaine | un dépôt de fichier devient disponible après analyse | ☐ |
| A4 | Planifier la sauvegarde quotidienne | cron (étape 4) avec `BACKUP_COPY` | un dossier daté dans `backups/` et sur le second support | ☐ |
| A5 | Tester la restauration (pile jetable) | `deploy/scripts/test-restore.sh` | « RESTAURATION VÉRIFIÉE » | ☐ |
| A6 | Saisir les données de départ | étape 5 (paramètres, comptes, modules, rôles, statistiques) | les onglets voulus sont actifs | ☐ |
| A7 | Contrôle avant ouverture | `BACKUP_COPY=<dossier> deploy/scripts/preflight.sh https://<domaine>` | « Aucun point bloquant. » | ☐ |
| A8 | Test de charge | étape 7, point 4 ; remettre `RATE_LIMIT_FACTOR` à 1 ensuite | p95 de l'API sous 300 ms, recherche sous 1 s | ☐ |

## 3. Essais manuels

| # | Essai | Support | Fait |
| - | ----- | ------- | :--: |
| E1 | Exigences obligatoires, avec un compte de chaque rôle et un visiteur | [recette.md](recette.md) | ☐ |
| E2 | Clavier seul, puis lecteur d'écran NVDA, zoom à 200 % | [accessibilite.md](accessibilite.md) | ☐ |
| E3 | Téléphone Android (Chrome) et iPhone (Safari) | ENF-06 | ☐ |
| E4 | Test d'intrusion ou audit de configuration ; anomalies critiques et élevées corrigées | [security.md](security.md) | ☐ |

## 4. À décider

La colonne « Aujourd'hui » dit ce que fait l'application si rien ne change.

| # | Question | Aujourd'hui | Décision |
| - | -------- | ----------- | -------- |
| D1 | Comptes locaux, ou raccordement à l'annuaire AD/LDAP ? | comptes locaux | |
| D2 | Nombre réel d'agents et de connexions simultanées ? | hypothèse : 500 comptes, 100 simultanés | |
| D3 | Qui valide les actualités, qui désigne les contributeurs ? | rôles attribués par l'administrateur | |
| D4 | Durée de conservation des documents et du journal d'audit ? | le journal n'est jamais purgé | |
| D5 | Rotation des journaux : par taille suffit-elle ? (ENF-08 dit « hebdomadaire ») | 8 fichiers de 20 Mo par conteneur | |
| D6 | Seuils de limitation de débit | tableau de [security.md](security.md) | |
| D7 | Annuaire : faut-il la fonction et le téléphone ? | non affichés, absents des comptes | |
| D8 | Liste réelle des applications de la DSSI | les fiches de la maquette sont des exemples | |
| D9 | Couleurs institutionnelles (le logo est intégré) | couleurs provisoires ; recalculer les contrastes si elles changent | |
| D10 | Types de publication statistique (avec la branche) | proposition à confirmer | |
| D11 | Module « Foire aux questions » remplacé par l'Assistant documentaire : confirmé ? | remplacé | |
| D12 | Hébergement du code : GitHub public, ou outil interne ? | dépôt GitHub public | |

Les points propres à l'Assistant IA (matériel, modèles, corpus) sont en section 12 du cahier des charges ; ils seront à
trancher au début de la phase 7.

## 5. Après l'ouverture

Ouvrir d'abord à un groupe pilote (une à deux semaines), puis à tous. Exploitation courante :
[mise-en-service.md](mise-en-service.md), étape 8. L'intégration continue lance `npm audit` : de nouvelles alertes
apparaissent avec le temps sans changement du code ; prévoir quelqu'un pour appliquer les correctifs de dépendances.

## Signature

| | |
| --- | --- |
| Points ouverts ou réserves | |
| Phase 6 validée (oui / non) | |
| Autorisation de démarrer la phase 7 (oui / non) | |
| Responsable de la DSSI, date, signature | |
