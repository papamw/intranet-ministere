# Exploitation : sauvegarde, restauration, journaux

Exigences : ENF-03, ENF-04, ENF-08.

## Sauvegarde (ENF-04)

`deploy/scripts/backup.sh` sauvegarde la base (`pg_dump`, format personnalisé) et les fichiers déposés (archive
`tar.gz`) dans `backups/intranet-AAAAMMJJ-HHMMSS/`, avec un fichier `SHA256SUMS`. Elle refuse une sauvegarde vide,
supprime les sauvegardes de plus de 30 jours (`KEEP_DAYS`) et copie le résultat sur un **second support** si
`BACKUP_COPY` désigne un dossier monté (NFS, disque externe).

Planification quotidienne (cron du serveur, depuis la racine du dépôt) :

```
0 2 * * *  cd /opt/intranet && BACKUP_COPY=/mnt/secours deploy/scripts/backup.sh >> backups/backup.log 2>&1
```

Une sauvegarde est obligatoire avant chaque mise à jour.

## Restauration

`deploy/scripts/restore.sh backups/intranet-AAAAMMJJ-HHMMSS` vérifie les sommes de contrôle, demande confirmation,
arrête l'API, recrée la base, la recharge, remplace les fichiers déposés, puis redémarre. **Destructif.**

À tester sur la préproduction avant la mise en production, puis chaque trimestre :

1. Créer un agent et déposer un fichier ; lancer une sauvegarde.
2. Supprimer l'agent et le fichier ; lancer la restauration.
3. Vérifier `GET /api/health`, que l'agent se connecte et que le fichier se télécharge.

**Test automatisé** : `deploy/scripts/test-restore.sh` joue tout le cycle sur une pile jetable (marqueurs, sauvegarde,
perte, restauration, vérification de la base, des fichiers et de l'API).

**État (25/11/2026)** : la sauvegarde a été exécutée et vérifiée sur la pile Docker (base restaurable : 64 tables
listées par `pg_restore -l`, fichiers présents dans l'archive, second support copié). La restauration complète a réussi
avec `test-restore.sh` sur une pile jetable d'un poste de développement. **Elle reste à rejouer sur le serveur cible**
par la DSSI avant la mise en production (point 5 de la section 11).

## Journaux (ENF-08)

- **API** : une ligne JSON par événement, sur la sortie standard du conteneur.
- **Nginx** : journal d'accès en JSON (heure, adresse, méthode, chemin **sans paramètres**, statut, durée), sans cookie
  ni mot de passe.
- **Rotation** : pilote `json-file` de Docker, 8 fichiers de 20 Mo par conteneur (`docker-compose.yml`). Écart avec
  l'exigence « rotation hebdomadaire » : la rotation est par taille, pas par semaine ; à confirmer avec la DSSI ou
  remplacer par un collecteur de journaux du ministère.
- Lecture : `docker compose logs api`.

## Disponibilité (ENF-03)

`restart: unless-stopped` sur chaque service ; point de contrôle `GET /api/health` (utilisé par le `HEALTHCHECK` de
l'image de l'API).
