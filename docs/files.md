# Fichiers du noyau (AD-08, ES-05, EF-34)

Le noyau reçoit, contrôle, analyse, stocke et sert les fichiers ; les modules (Partage de données, Actualités) décident
**qui** y a accès. Code : `apps/api/src/core/files/`.

## Chemin d'un fichier

1. **Réception** (`FilesService.receive`) : `multipart/form-data`, champ `file`, lu en flux (jamais entier en mémoire).
   Le module vérifie son propre droit *avant* l'appel ; les champs texte (niveau d'accès…) reviennent dans `fields`.
2. **Contrôle** : extension dans la liste blanche (`files.allowed_extensions`), taille maximale (`files.max_size_mb`,
   100 par défaut), **type réel par signature binaire** (un `.pdf` qui n'en est pas un est refusé), SHA-256 calculé
   par le serveur. Le nom d'origine n'est conservé qu'en base ; le nom de stockage est aléatoire.
3. **Attente** : le fichier est `pending`, hors de la zone servie. Aucun lecteur ne le voit.
4. **Analyse** : tâche `core.files.scan` sur la file `jobs`, client `clamd` (protocole `INSTREAM`, réseau interne
   seulement). Cinq tentatives si `clamd` ne répond pas : le fichier reste `pending` et rien n'est servi ; après
   la dernière, il passe en `error`.
5. **Résultat** : `clean` (déplacé dans la zone servie) ou `infected` (déplacé en **quarantaine**, signature notée).
   Le module propriétaire est averti par son crochet `scanned` (notification du déposant, visibilité).
6. **Téléchargement** (`FilesService.send`) : seulement si `clean`, sinon 404. En-têtes :
   `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, type fixé par le serveur,
   `Content-Security-Policy: default-src 'none'; sandbox`, `Cache-Control: private, no-cache`.

## Quarantaine

- Un fichier infecté n'est jamais servi, **même à l'administrateur**.
- Purge définitive après `files.quarantine_days` jours (30 par défaut, **à confirmer**), tâche
  `core.files.purge-quarantine` ; chaque suppression est tracée (`core.files.deleted`).
- Administration > Fichiers (`/admin/fichiers`, droit `core.files.manage`) : liste par état (quarantaine, échec,
  attente), signature détectée, relance de l'analyse, suppression définitive après confirmation.

| Méthode | Route | Rôle |
| ------- | ----- | ---- |
| GET | `/admin/files?status=infected\|error\|pending&page&pageSize` | liste |
| GET | `/admin/files/limits` | taille maximale et extensions |
| POST | `/admin/files/:id/rescan` | relancer l'analyse |
| DELETE | `/admin/files/:id` | supprimer un fichier infecté ou en erreur |

## Brancher un module

```ts
this.files.registerOwner('mon-module', {
  scanned: async (file) => { /* sain ou infecté : mettre à jour, notifier */ },
  purged: async (ids) => { /* retirer les références aux fichiers purgés */ },
});
const { file, fields } = await this.files.receive(req, { ownerModule: 'mon-module', uploadedById });
await this.files.send(res, storedFileId, nomAffiché); // après avoir vérifié le droit d'accès
```

Le module garde ses propres métadonnées et référence `stored_files.id` sans clé étrangère (AD-03). Contrat du noyau
1.2.0 (`src/core/modules/version.ts`).

## Déploiement

- Conteneur `clamd` dans `deploy/docker-compose.dev.yml` et `deploy/docker-compose.yml`, sans port publié.
- `FILES_DIR` : volume des fichiers (`/var/lib/intranet/files` en production) ; `CLAMD_HOST`, `CLAMD_PORT`.
- Nginx : `client_max_body_size 200m`, au-dessus de la taille maximale applicative.
- **Signatures ClamAV** : en développement et en intégration continue, `freshclam` au démarrage. En production
  (pas d'accès externe, ENF-05) : miroir interne ou import manuel (`cvdupdate`) — **à décider avant la phase 6**.
