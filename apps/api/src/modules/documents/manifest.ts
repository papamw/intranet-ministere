import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'documents',
  name: 'Partage de données',
  description: 'Espaces documentaires par direction avec niveaux d’accès.',
  version: '0.1.0',
  minCoreVersion: '1.0.0',
  route: '/documents',
  row: 'main',
  order: 30,
  permissions: {
    'documents.upload': ['contributor', 'admin'],
  },
});
