import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'contacts',
  name: 'Contacts utiles',
  description: 'Numéros d’urgence, permanences et correspondants par service.',
  version: '0.1.0',
  minCoreVersion: '1.0.0',
  route: '/contacts',
  // Rangée du bas, à l'extrême droite (après Administration) : 7 onglets en bas, 6 en haut.
  row: 'main',
  order: 70,
  comingSoon: true,
  defaultEnabled: false,
});
