# Maquette de référence — Intranet du ministère

Ces fichiers sont la maquette validée. À placer dans `docs/maquette/` du dépôt.

## Contenu
- `Main`, `Actualites`, `Documents`, `Outils`, `Applications`, `Admin` (`.dc.html`) : les six pages en version ordinateur.
- `*Mobile.dc.html` : enveloppes de 390 px de large qui affichent la page correspondante (même code, rendu mobile).
- `canvas.json` : position des planches (sans intérêt pour le développement).

## Comment les lire
Ce sont des fichiers HTML + CSS ordinaires, avec quelques marques propres à l'outil de maquette :
- `{{valeur}}` : donnée d'exemple à remplacer par une donnée réelle venue de l'API.
- `<sc-for list="{{liste}}" as="x">` : répétition d'un bloc (cartes, lignes de tableau).
- `<sc-if value="{{menuOpen}}">` : affichage conditionnel (menu mobile).
- Le bloc `<script type="text/x-dc">` en bas de chaque page contient les données d'exemple (`renderVals`).
Ne pas chercher à exécuter ces fichiers tels quels : ils servent de référence pour la structure, le CSS exact et les textes.

## À reproduire à l'identique
- Barre verte avec onglets en briques (CSS dans le `<style>` de chaque page : classes `.nav`, `.tabs`, `.burger`, `.mpanel`).
- Largeur d'onglet 168 px, rangée du haut enfoncée de 16 px, seuil mobile 1280 px.
- Couleurs, polices (IBM Plex Sans), cartes, boutons : voir les valeurs dans le CSS et la section 4 du cahier des charges.
Le contenu textuel (noms, chiffres, dates) est un exemple.
