import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'home',
  name: 'Accueil',
  description:
    "Page d'accueil : salutation, annonce épinglée, accès rapides, blocs des modules actifs.",
  version: '0.1.0',
  minCoreVersion: '1.0.0',
  route: '/',
  row: 'main',
  order: 10,
  core: true,
});
