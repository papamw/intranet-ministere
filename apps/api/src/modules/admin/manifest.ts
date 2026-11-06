import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'admin',
  name: 'Administration',
  description: 'Modules, rôles, utilisateurs, journal d’audit et paramètres du noyau.',
  version: '0.1.0',
  minCoreVersion: '1.0.0',
  route: '/admin',
  row: 'main',
  order: 60,
  core: true,
  defaultRoles: ['admin'],
});
