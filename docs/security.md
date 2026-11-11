# Sécurité : durcissement de la phase 6

| Exigence | Réalisation |
| -------- | ----------- |
| ES-07 | Nginx : `Content-Security-Policy` (`default-src 'self'`, `object-src 'none'`, `base-uri`, `form-action`, `frame-ancestors 'none'`), `Strict-Transport-Security` (effectif seulement derrière HTTPS : domaine et certificat à fournir), `X-Frame-Options: DENY`, `Referrer-Policy`, `X-Content-Type-Options` |
| ES-08 | Garde global `RateLimitGuard` (`core/security/rate-limit.ts`), décorateur `@RateLimit` |
| ES-09 | Inchangé : le journal d'audit retire mots de passe et jetons ; l'excès de requêtes est tracé (`security.rate_limited`, une fois par fenêtre) |
| ES-12 | Images sans droits root (`USER node`, `nginx-unprivileged`) ; seul Nginx publie un port |

## Limitation de débit (ES-08)

| Route | Limite | Clé |
| ----- | ------ | --- |
| `POST /api/auth/login` | 200 / 15 min | adresse IP (le blocage par compte, 5 échecs / 15 min, existe déjà : ES-01). Valeur large exprès : tout un site peut sortir par une seule adresse (traduction d'adresses du ministère) et se connecter au même moment le matin (ENF-01) |
| `POST /api/auth/change-password` | 10 / 15 min | compte (le jour de la mise en service, tout un site change son mot de passe provisoire derrière une même adresse) |
| `GET /api/search` | 60 / min | compte (adresse pour un visiteur) |
| Import CSV des comptes (aperçu et import) | 30 / h | compte |
| Export du journal d'audit | 10 / h | compte |

Réponse : 429, en-tête `Retry-After`, message « Trop de requêtes ». Les compteurs sont **en mémoire du processus
API** : une seule instance est déployée ; avec plusieurs instances, la limite serait par instance. Ils repartent à zéro
au redémarrage. Les valeurs sont celles proposées dans `docs/phase-6-plan.md` ; à confirmer par la DSSI.

`RATE_LIMIT_FACTOR` multiplie toutes les limites (1 par défaut) ; les tests le fixent très haut parce qu'ils ouvrent des
centaines de sessions depuis la même adresse.

L'adresse IP vient de `X-Forwarded-For` posé par Nginx (`trust proxy` = 1) : l'API ne doit jamais être publiée
directement.
