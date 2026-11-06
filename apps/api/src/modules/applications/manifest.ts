import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'applications',
  name: 'Applications DSSI',
  description:
    'Vitrine des applications développées par la DSSI, avec description et lien d’accès.',
  version: '0.1.0',
  minCoreVersion: '1.0.0',
  route: '/applications',
  row: 'main',
  order: 50,
  permissions: {
    'applications.manage': ['admin'],
  },
});
