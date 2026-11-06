import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'tools',
  name: 'Outils informatiques',
  description: 'Catalogue de logiciels validés, avec empreintes de vérification.',
  version: '0.1.0',
  minCoreVersion: '1.0.0',
  route: '/outils',
  row: 'main',
  order: 40,
  permissions: {
    'tools.manage': ['admin'],
  },
});
