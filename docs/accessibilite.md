# Accessibilité : contrôles de la phase 6 (EA-01 à EA-10)

## Automatisés (à chaque exécution de `npm run test:a11y`)

axe-core (WCAG 2.1 A et AA) sur **19 pages** à 1440 px et 390 px, menu mobile ouvert et page de connexion compris :
accueil, actualités, partage de données (6 pages), outils (3), applications (3), administration (4), recherche,
**annuaire**. Aucune violation.

Contrôles de structure (`e2e/gabarit.spec.ts`) : `lang="fr"`, lien « Aller au contenu », un seul `h1`, repères,
absence de ressource externe, pas de défilement horizontal à 390 px.

## Calculés (EA-04)

| Paire | Rapport | Seuil |
| ----- | ------- | ----- |
| `#E3EFE8` sur `#136B47` | 5,52:1 | 4,5:1 |
| blanc sur `#0E5A3A` | 8,26:1 | 4,5:1 |

Aucun ajustement nécessaire. Si la DSSI remplace les couleurs provisoires par celles du ministère, refaire ce calcul.

## Manuels (à faire à la recette : non automatisables ici)

À parcourir **au clavier seul**, puis avec **NVDA + Firefox ou Chrome** : connexion et changement de mot de passe,
recherche (barre du haut → résultats), annuaire, import CSV (aperçu, erreurs, mots de passe provisoires),
paramètres et logo, schéma d'architecture, dépôt d'un fichier, publication d'une actualité.

Pour chaque page, vérifier : l'ordre de tabulation suit l'ordre visuel (EA-01) ; le focus est visible, contour de 3 px
(EA-01) ; les erreurs et les résultats sont annoncés (EA-07, `role="status"` / `role="alert"`) ; le zoom à 200 %
n'enlève aucun contenu (EA-08) ; les cibles tactiles font 44 px au moins (EA-05) ; avec « réduire les animations »
activé, plus d'animation (EA-08).

| Page | Clavier | NVDA | Zoom 200 % | Remarque |
| ---- | :-----: | :--: | :--------: | -------- |
| Connexion / mot de passe | | | | |
| Recherche et résultats | | | | |
| Annuaire | | | | |
| Import CSV | | | | |
| Paramètres | | | | |
| Architecture | | | | |
| Documents (dépôt) | | | | |
| Actualités (édition) | | | | |
