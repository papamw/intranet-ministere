import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'training',
  name: 'Formations',
  description: 'Catalogue et inscriptions aux formations.',
  version: '0.1.0',
  minCoreVersion: '1.0.0',
  route: '/formations',
  row: 'complementary',
  order: 40,
  comingSoon: true,
  defaultEnabled: false,
});
