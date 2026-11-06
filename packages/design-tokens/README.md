# Jetons de design

Seul package à modifier pour l'identité visuelle (couleurs, polices, logo).

- `tokens.css` : variables CSS (`--vert-barre`, `--or`, …). Aucune valeur de couleur ne doit apparaître ailleurs
  (contrôlé par `npm run lint`).
- `fonts.css` : IBM Plex Sans 400/500/600/700, embarquée via `@fontsource` (aucun appel réseau à l'exécution).
- `logo.svg` : logo provisoire, à remplacer par le fichier officiel (même nom, 44 × 44 px de préférence).
