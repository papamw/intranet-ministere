import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'news',
  name: 'Actualités et annonces',
  description: 'Publication et validation des communications internes.',
  version: '0.1.0',
  minCoreVersion: '1.0.0',
  route: '/actualites',
  row: 'main',
  order: 20,
  permissions: {
    'news.publish': ['editor', 'admin'],
  },
});
