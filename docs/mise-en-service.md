# Mise en service : guide pas à pas

Pour l'administrateur de la DSSI. Durée indicative : une demi-journée, hors délais d'obtention du certificat. Les
exigences de recette sont dans `docs/recette.md`.

## 0. Ce qu'il faut avoir avant de commencer

| Élément | Pourquoi |
| ------- | -------- |
| Serveur Linux, Docker 24 ou plus avec le plugin Compose 2.24 ou plus | la pile tourne dans Docker |
| 4 Go de mémoire, 20 Go de disque libres au départ (plus selon le volume de fichiers) | base, fichiers déposés, signatures antivirus |
| Nom de domaine interne (ex. `intranet.infra.gouv.sn`) pointant vers le serveur | HTTPS et cookie de session |
| Certificat TLS du domaine : `fullchain.pem` (certificat + intermédiaires) et `privkey.pem` | HTTPS (ES-07) |
| Un poste avec accès à Internet, pour les signatures antivirus | le serveur n'en a pas (ENF-05) |
| Un second support pour les sauvegardes (partage monté, disque externe) | ENF-04 |

## 1. Installer

```bash
git clone <url-du-depot> intranet && cd intranet
deploy/scripts/install.sh --admin <matricule> <courriel> <prénom> <nom> DSSI
```

Le script crée `.env` avec des secrets aléatoires, construit et démarre la pile, attend l'API et crée le premier
administrateur (mot de passe provisoire affiché une seule fois). Sans certificat encore disponible, ajouter `--http`
pour un essai : **jamais en production**.

## 2. Activer HTTPS

1. Déposer le certificat dans `deploy/certs/` sous les noms `fullchain.pem` et `privkey.pem`
   (`chmod 600 deploy/certs/privkey.pem`). Ce dossier n'est jamais versionné.
2. Dans `.env` : `COOKIE_SECURE=true`, et éventuellement `HTTPS_PORT=443`, `HTTP_REDIRECT_PORT=80`.
3. Redémarrer avec le complément HTTPS :

```bash
docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.tls.yml --env-file .env up -d
```

Le port 80 renvoie vers HTTPS. Pour la suite, utiliser toujours ces deux fichiers `-f` ensemble (ou en faire un alias).
Le certificat se renouvelle en remplaçant les deux fichiers puis `docker compose … restart web`.

## 3. Antivirus : signatures hors ligne

Le serveur n'a pas accès à Internet : l'antivirus ne peut pas se mettre à jour seul.

1. Dans `.env` : `CLAMAV_NO_FRESHCLAMD=true`.
2. Sur un poste connecté : `mkdir clamav-db && docker run --rm -v "$PWD/clamav-db:/var/lib/clamav" --entrypoint freshclam clamav/clamav:1.4`
3. Copier le dossier `clamav-db` sur le serveur, puis `deploy/scripts/clamav-import.sh /chemin/vers/clamav-db`.
4. **Répéter chaque semaine** (planifier un rappel). Des signatures périmées laissent passer les menaces récentes ;
   `preflight.sh` avertit au-delà de 7 jours. Si le ministère a un miroir interne ClamAV, le brancher à la place est
   préférable (décision à prendre avec la DSSI).

Un fichier dont l'analyse échoue ou n'est pas faite n'est jamais servi (EF-34) : une panne de l'antivirus ne laisse
rien passer, elle bloque les dépôts.

## 4. Sauvegardes

```bash
crontab -e
0 2 * * *  cd /opt/intranet && BACKUP_COPY=/mnt/secours deploy/scripts/backup.sh >> backups/backup.log 2>&1
```

Lancer une première sauvegarde à la main. **Avant d'ouvrir, jouer le test de restauration complet**, qui s'exécute sur
une pile jetable (sans toucher à la production) et dit « RESTAURATION VÉRIFIÉE » ou échoue :

```bash
deploy/scripts/test-restore.sh
```

Puis, pour restaurer une vraie sauvegarde (`docs/operations.md`) :

```bash
deploy/scripts/backup.sh
deploy/scripts/restore.sh backups/intranet-AAAAMMJJ-HHMMSS
```

La restauration supprime la base et les fichiers actuels : à ne jamais lancer sur un serveur en service sans
sauvegarde récente.

## 5. Données de départ

1. Se connecter en administrateur, changer le mot de passe provisoire.
2. **Administration > Paramètres** : nom du ministère, logo officiel (PNG ou JPEG, 2 Mo au plus), durée de session.
3. **Administration > Utilisateurs > Import** : importer les agents par fichier CSV (200 par fichier, aperçu avant
   création). Distribuer les mots de passe provisoires : ils ne sont affichés qu'une fois.
4. **Administration > Modules** : activer les modules voulus. **Une installation neuve active tout ; une instance
   mise à jour garde l'état précédent** (Salles, Formations, Support peuvent être encore « bientôt disponibles »).
5. Créer les espaces documentaires et les rôles particuliers (responsable de formation, gestionnaire de salles :
   permissions `training.manage`, `rooms.manage`) dans **Administration > Rôles**.
6. Statistiques : désigner les agents de la branche dans **Statistiques > Responsables** (`docs/statistics.md`).
7. Support : décider qui est technicien (`support.manage`) ; renseigner les coordonnées du support dans
   `docs/guide-agent.md`.

## 6. Contrôle avant ouverture

```bash
BACKUP_COPY=/mnt/secours deploy/scripts/preflight.sh https://intranet.infra.gouv.sn
```

Il vérifie : secrets, HTTPS et en-têtes de sécurité, services en marche, âge des signatures antivirus, dernière
sauvegarde et ses sommes de contrôle, planification, espace disque. **Aucun point bloquant** est requis.

## 7. Recette puis ouverture progressive

1. Dérouler `docs/recette.md` avec un compte de chaque rôle (agent, contributeur, éditeur, administrateur) et un visiteur.
2. Parcours clavier et NVDA, essai sur téléphone Android et iPhone (`docs/accessibilite.md`).
3. Test d'intrusion ou audit de configuration ; corriger les anomalies critiques et élevées.
4. Refaire le test de charge sur ce serveur avec des données réelles :
   `RATE_LIMIT_FACTOR=100 docker compose … up -d api` puis `scripts/load-test.mjs` (voir l'en-tête du script), puis
   **remettre `RATE_LIMIT_FACTOR` à 1**.
5. Signature du responsable de la DSSI.
6. **Groupe pilote** (la DSSI et quelques directions) pendant une à deux semaines, puis ouverture à tous.

## 8. Exploitation courante

| Tâche | Fréquence | Commande ou document |
| ----- | --------- | -------------------- |
| Sauvegarde | quotidienne (cron) | `deploy/scripts/backup.sh` |
| Signatures antivirus | hebdomadaire | `deploy/scripts/clamav-import.sh` |
| Test de restauration | trimestriel | `docs/operations.md` |
| Mise à jour | à chaque version | sauvegarde, `git pull`, `up -d --build` (`deploy/README.md`) |
| Contrôle | après chaque changement | `deploy/scripts/preflight.sh` |
| Journaux | au besoin | `docker compose logs api`, Administration > Journal d'audit (export CSV) |
| Certificat | avant expiration | remplacer les deux fichiers, redémarrer `web` |

## 9. En cas de problème

- **L'API ne démarre pas** : `docker compose logs api` ; une clé de session d'exemple ou absente est refusée au démarrage.
- **Impossible de se connecter en HTTPS** : certificat illisible (`docker compose logs web`) ou `COOKIE_SECURE=true`
  sans HTTPS.
- **Les dépôts de fichiers restent « en attente »** : l'antivirus est arrêté ou sans signatures
  (`docker compose logs clamd`, `clamav-import.sh`).
- **Retour en arrière après une mise à jour** : restaurer la sauvegarde faite avant la mise à jour et revenir à la
  version précédente du code.
