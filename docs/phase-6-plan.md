# Phase 6 — Finition et mise en service : plan

Exigences visées (section 10) : EA-01 à EA-10, ES-07 à ES-12, ENF-01 à ENF-10, plus le module d'essai Annuaire.

Critère d'acceptation : _recette de la section 11 signée par la DSSI._

**Statut : en cours** — bilan intermédiaire dans `docs/phase-6.md`. La phase 5 est validée (demande du responsable du projet, 11/11/2026). Branche `phase-6-finition`, issue de `phase-5-recherche-administration`.

## État de départ (constaté dans le dépôt)

| Sujet | Existant | Écart |
| ----- | -------- | ----- |
| Annuaire | manifeste + README API (`modules/directory`) | pas de route, pas d'interface |
| En-têtes (ES-07) | CSP, X-Frame-Options, nosniff, Referrer-Policy dans Nginx | pas de HSTS ; CSP à revérifier sur toutes les pages |
| Limitation de débit (ES-08) | seulement sur les dépôts de fichiers (noyau) | connexion, recherche, import, mot de passe : à faire |
| Sauvegarde (ENF-04) | rien | scripts, planification, rétention 30 jours, second support, test de restauration |
| Journaux (ENF-08) | journaux Nest en texte | JSON structuré, rotation hebdomadaire, Nginx en JSON |
| Conteneurs (ES-12) | `restart: unless-stopped`, un seul port publié | utilisateur non root et réseau interne : à vérifier image par image |
| Dépendances (ES-11) | `npm audit --audit-level=high` dans `npm run ci` | image de base minimale à vérifier |
| Couverture (ENF-09) | non mesurée | seuil de 70 % sur le noyau à instrumenter |
| Guide (ENF-10) | `deploy/README.md` de la phase 0 | guide administrateur et guide de l'agent à écrire |

## Étapes

1. **Module d'essai Annuaire** — lecture seule, alimenté par les comptes (nom, direction, courriel professionnel,
   téléphone si renseigné) ; recherche et filtre par direction ; fournisseur de recherche ; respect de la visibilité des
   comptes ; **aucune modification du noyau** (preuve du mécanisme : test d'ablation, désactivation, `new:module`).
2. **Accessibilité (EA-01 à EA-10)** — audit axe-core sur **toutes** les pages (et non plus six) à 1440 px et 390 px ;
   contrastes `#E3EFE8` sur `#136B47` et blanc sur `#0E5A3A` mesurés (EA-04) ; cibles de 44 px, zoom 200 %,
   `prefers-reduced-motion`, annonces `aria-live` ; **parcours clavier et NVDA** des pages récentes (recherche, import,
   paramètres, architecture), dont la liste de contrôle est livrée à la DSSI car NVDA ne s'automatise pas ici.
3. **Durcissement (ES-07 à ES-12)** — HSTS ; CSP revérifiée sans `unsafe-*` ; limitation de débit par IP et par compte
   (connexion, changement de mot de passe, recherche, import, export) avec message clair et entrée au journal ; contrôle
   des secrets (aucun dans le dépôt, fichiers de secrets Docker) ; utilisateurs non root, réseau interne pour la base et
   ClamAV ; audit des dépendances sans anomalie élevée ; conservation du journal d'audit ≥ 12 mois (vérifier qu'aucune
   purge ne l'efface).
4. **Exploitation (ENF-03, 04, 08)** — sauvegarde quotidienne de la base et des fichiers (rétention 30 jours, copie sur un
   second support configurable), script de restauration, **test de restauration complet** documenté ; journaux JSON de
   l'API et de Nginx avec rotation hebdomadaire, sans donnée personnelle superflue ; `GET /api/health` et redémarrages
   automatiques vérifiés.
5. **Performance (ENF-01, 02)** — test de charge reproductible (100 connexions simultanées, 500 comptes) : p95 API
   < 300 ms hors téléchargement, recherche < 1 s, page < 2 s ; réglages si nécessaire (index, pool de connexions).
6. **Maintenabilité (ENF-07, 09)** — couverture du noyau ≥ 70 % mesurée en intégration continue ; textes tous dans les
   fichiers de traduction ; dates `jj/mm/aaaa` en Africa/Dakar contrôlées.
7. **Documentation et recette** — `deploy/README.md` réécrit (installation sur serveur vierge en moins d'une heure,
   ENF-10, vérifiée sur une machine neuve), guide administrateur (installation, sauvegarde, mise à jour, ajout d'un
   module), guide de l'agent (une page), **grille de recette** de la section 11 (chaque exigence EF (M), chaque rôle),
   bilan `docs/phase-6.md`.

## Tests

- Intégration : limitation de débit (dépassement, réinitialisation, par compte et par IP), Annuaire par rôle.
- Playwright + axe-core : toutes les pages, deux largeurs ; parcours clavier.
- Ablation : l'application démarre sans l'Annuaire et sans chaque autre module.
- Exploitation : sauvegarde puis restauration sur une base vide, comparaison des données et des fichiers.
- Charge : script versionné, résultats consignés dans le bilan.

## À décider avec la DSSI

| Question | Proposition |
| -------- | ----------- |
| Seuils de limitation de débit | connexion : 5 échecs / 15 min par compte et 20 / 15 min par IP ; recherche : 60 / min ; import et export : 10 / h |
| Second support de sauvegarde | dossier monté (NFS ou disque externe) configurable ; la cible réelle est à fournir |
| Champs visibles dans l'annuaire | nom, direction, courriel ; téléphone seulement s'il existe ; visible des agents connectés seulement |
| Authentification | comptes locaux en version 1 ou raccordement LDAP/AD (section 12, encore ouvert) |
| Domaine et certificat TLS | requis pour HSTS et la recette en préproduction |
| Source des signatures ClamAV hors ligne | reporté de la phase 3 ; à trancher avant la mise en service |
| Durée de conservation de la quarantaine | 30 jours (inchangé) |
| Pentest ou audit de configuration | par la DSSI ou un prestataire ; sa date conditionne la recette |

## Hors périmètre

Assistant documentaire (phase 7), autres modules complémentaires (Support, Salles, Formations) : emplacements désactivés
seulement.
