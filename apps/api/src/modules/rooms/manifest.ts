import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'rooms',
  name: 'Réservation de salles',
  description: 'Calendrier de disponibilité des salles de réunion.',
  version: '0.1.0',
  minCoreVersion: '1.0.0',
  route: '/salles',
  row: 'complementary',
  order: 30,
  comingSoon: true,
  defaultEnabled: false,
  defaultRoles: ['editor', 'admin'],
});
