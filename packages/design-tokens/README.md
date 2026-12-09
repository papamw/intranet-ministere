# Jetons de design

Seul package à modifier pour l'identité visuelle (couleurs, polices, logo).

- `tokens.css` : variables CSS (`--vert-barre`, `--or`, …). Aucune valeur de couleur ne doit apparaître ailleurs
  (contrôlé par `npm run lint`).
- `fonts.css` : IBM Plex Sans 400/500/600/700, embarquée via `@fontsource` (aucun appel réseau à l'exécution).
- `logo.png` : logo officiel complet du ministère (drapeau, « MI », nom), fond blanc, 480 px de large. Page de connexion.
- `logo-mark.png` : le même logo sans la ligne de texte (drapeau et « MI »), 320 px de large. Barre de navigation, où le
  texte serait illisible à 44 px. Affiché sur une pastille blanche, car le dessin est noir.
- `apps/web/public/favicon.png` en est la version carrée 64 px (icône de l'onglet).
- Pour changer de logo : remplacer ces fichiers ; l'administrateur peut aussi déposer un logo par installation
  (Administration > Paramètres), qui prend alors la place de `logo-mark.png`.
