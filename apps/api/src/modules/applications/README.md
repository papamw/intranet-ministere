# Module « Applications DSSI » (phase 4)

Vitrine des applications développées par la DSSI (EF-50 à EF-55). Dépend du noyau seulement.

- **Lecture libre** (AD-11) : les fiches se lisent sans connexion. **Ouvrir** une application exige une connexion :
  `GET /applications/:id/open` compte le clic puis redirige vers l'adresse, qui n'est donnée qu'à l'administrateur.
- Une application en maintenance ne s'ouvre pas (403 côté serveur) ; une application masquée répond 404 aux agents.
- Adresses d'accès et de guide : `http` ou `https` seulement, sans identifiant (ES-04).
- Domaines : table `categories` du noyau (`kind = application`), gérés par l'administrateur.
- Idées d'application : statut (`received`, `studying`, `accepted`, `refused`) et réponse ; l'administrateur est notifié,
  l'auteur reçoit la réponse.

Routes : `docs/tools-api.md`.
