import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'directory',
  name: 'Annuaire des agents',
  description: 'Recherche d’un agent ou d’un service par nom ou direction.',
  version: '0.2.0',
  minCoreVersion: '1.4.0',
  route: '/annuaire',
  row: 'complementary',
  order: 10,
  defaultRoles: ['agent', 'contributor', 'editor', 'admin'],
  permissions: {
    // Données personnelles : réservé aux agents connectés (jamais aux visiteurs).
    'directory.read': ['agent', 'contributor', 'editor', 'admin'],
  },
});
