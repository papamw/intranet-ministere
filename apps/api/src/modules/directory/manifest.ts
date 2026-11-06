import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'directory',
  name: 'Annuaire des agents',
  description: 'Recherche d’un agent ou d’un service par nom, direction ou fonction.',
  version: '0.1.0',
  minCoreVersion: '1.0.0',
  route: '/annuaire',
  row: 'complementary',
  order: 10,
  comingSoon: true,
  defaultEnabled: false,
});
