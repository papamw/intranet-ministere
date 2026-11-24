import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'media',
  name: 'Médiathèque',
  description: 'Photos, vidéos et documents de communication du ministère.',
  version: '0.1.0',
  minCoreVersion: '1.0.0',
  route: '/mediatheque',
  row: 'complementary',
  order: 60,
  comingSoon: true,
  defaultEnabled: false,
});
