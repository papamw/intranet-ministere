# Phase 2 — Accueil, actualités et notifications : bilan

Branche : `phase-2-accueil-actualites` (issue de `main` après la phase 1). Exigences visées (section 10) : EF-05,
EF-10 à EF-14, EF-20 à EF-25. Plan et décisions : `docs/phase-2-plan.md`.

## Critère d'acceptation

> Un éditeur publie une annonce, elle apparaît à l'accueil des agents, avec notification.

Démontré par `npm run test:fullstack` (vraie pile Docker : Nginx, API, PostgreSQL), test « phase 2 » :

1. un rédacteur écrit avec le vrai éditeur de texte riche (gras, titre) et soumet à validation ;
2. il ne peut pas valider sa propre publication : le bouton est absent et l'API répond 403 ;
3. un second éditeur voit la notification dans la cloche, l'ouvre, publie et met à la une ;
4. un agent voit l'annonce « À LA UNE » et dans « Actualités récentes » sur son accueil, reçoit la notification
   « Nouvelle annonce », l'ouvre (texte mis en forme) et la notification est marquée lue ;
5. le rédacteur est notifié une fois de la publication, l'éditeur qui publie ne l'est pas ;
6. désactiver le module Actualités retire ses blocs de l'accueil sans redémarrage ; le réactiver les ramène ;
7. **aucune violation de la politique de sécurité du contenu** de Nginx pendant tout le parcours, éditeur compris.

## Livré

| Domaine | Contenu | Document |
| ------- | ------- | -------- |
| Noyau | file de tâches avec exécuteur, notifications (service et routes), contrat du noyau 1.1.0 (`notificationTypes`, `homeBlocks`), registre des blocs et des actions d'accueil | `docs/jobs-notifications.md` |
| Actualités (API) | circuit de validation à quatre yeux, texte riche assaini, publication différée, archivage automatique, notes de service numérotées et versionnées, annonce à la une, agenda, catégories, notifications | `docs/news-api.md` |
| Accueil (API) | `GET /api/home` : salutation, actions, accès rapides configurables, blocs des modules actifs, isolation des pannes | `apps/api/src/modules/home/README.md` |
| Interface | page d'accueil de la maquette, cloche de notifications, module Actualités (liste, lecture, éditeur, file « À valider », « Mes publications », agenda, catégories), éditeur de texte riche chargé à la demande | ce document |

## Vérifié

| Contrôle | Résultat |
| -------- | -------- |
| Tests API (PostgreSQL) | 272 (deux exécutions successives sur la même base) |
| Tests unitaires de l'interface | 97 |
| Playwright, API simulée (1440 px et 390 px) | 63 e2e + 51 accessibilité (axe-core) |
| Parcours réel interface + API + base (Docker) | 9, dont l'acceptation de la phase 2 |
| `npm run lint` (ESLint, Prettier, couleurs en dur, ressources externes, dependency-cruiser) | 0 erreur |
| `npm audit --audit-level=high` | 0 alerte |

Les pages d'accueil, de liste, de lecture, de rédaction (éditeur compris), de validation, d'agenda, de catégories et la
cloche ouverte passent axe-core sans violation à 1440 px et à 390 px ; sur téléphone, aucune page ne défile
horizontalement et les colonnes de l'accueil passent l'une sous l'autre.

## Ce que les tests ont fait trouver

- **Verrouillage à tort** : la nouvelle version d'une note de service copie le numéro et était verrouillée dès son
  brouillon. Corrigé : seule une note publiée ou archivée est verrouillée.
- **Accessibilité de l'éditeur** : l'état « enfoncé » des boutons de la barre d'outils ne se mettait pas à jour.
  Corrigé (`shouldRerenderOnTransaction`).
- **Politique de sécurité du contenu** : ProseMirror injecte du CSS par défaut, ce que `style-src 'self'` interdit ;
  désactivé (`injectCSS: false`), les styles de l'éditeur sont dans la feuille de l'application.

## Écarts et décisions (à confirmer)

- **Pas de bus d'événements** : les notifications sont émises explicitement par le module (voir `docs/phase-2-plan.md`).
- **Références sans clé étrangère** entre les tables d'un module et celles du noyau (voir `docs/architecture.md`, AD-03).
- **Bouton « Publier une actualité »** de l'accueil : fourni par le module Actualités (action d'accueil avec son droit),
  pour que l'Accueil ne nomme aucun module.
- **Blocs d'ordre inférieur à 10** (« À la une ») : affichés au-dessus des accès rapides ; les autres en deux colonnes
  (principale, latérale). Convention à respecter par les modules suivants.
- **Alerte « système d'information »** de la maquette (encadré jaune de l'accueil) : non réalisée, aucune exigence du
  cahier des charges ne la décrit. À préciser (qui la saisit ? durée ?).
- **Icônes des accès rapides** : initiale du module dans la pastille, faute d'icône déclarée par les manifestes.
- **Lien « Demander à l'assistant »** et bloc « Poser une question » (EF-79) : phase 7.

## Reste à faire

- **Phase 3 (Partage de données)** : pièces jointes et image des actualités (EF-21, EF-22), bloc « Documents récents »
  (EF-12), notification « document déposé dans mon espace » (EF-05). Le mécanisme de blocs et de notifications les
  accueille sans modification du noyau.
- **Phase 5** : recherche globale (le champ de la barre blanche est encore inactif).
- **Phase 6** : focus rendu à l'élément déclencheur à la fermeture des panneaux, essai manuel au clavier et avec NVDA,
  TLS, limitation de débit.
- **Migration des textes** du gabarit de la phase 0 (pied de page, libellés de la barre) vers `fr.ts`.
