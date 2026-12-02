import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'home',
  name: 'Accueil',
  description:
    "Page d'accueil : salutation, annonce épinglée, accès rapides, blocs des modules actifs.",
  version: '0.2.0',
  minCoreVersion: '1.3.0',
  route: '/',
  row: 'main',
  order: 10,
  core: true,
  permissions: {
    // Voir la page d'accueil (tous les rôles).
    'home.read': ['visitor', 'agent', 'contributor', 'editor', 'admin'],
    // Choisir et ordonner les accès rapides (EF-11).
    'home.manage': ['admin'],
  },
  auditActions: ['home.quick_links_changed'],
});
