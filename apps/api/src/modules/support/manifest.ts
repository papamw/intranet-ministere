import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'support',
  name: 'Support informatique',
  description: 'Demandes d’assistance adressées à la DSSI.',
  version: '0.1.0',
  minCoreVersion: '1.0.0',
  route: '/support',
  row: 'complementary',
  order: 20,
  comingSoon: true,
  defaultEnabled: false,
});
