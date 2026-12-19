# Journal des modifications

## 2026-11-30

- Sécurité du déploiement. Le guide exige HTTPS et des cookies `Secure` en préproduction et en production. Il réserve les essais HTTP à la pile locale et précise que le port HTTP en amont doit être réservé au proxy de confiance.
- Vérification. Relecture du guide, de sa cohérence avec la configuration Docker Compose et des réglages documentés des cookies. Le déploiement réel reste à vérifier.
