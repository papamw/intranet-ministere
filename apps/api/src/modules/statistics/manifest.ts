import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'statistics',
  name: 'Statistiques',
  description: 'Rapports, annuaires et tableaux publiés par la branche statistiques.',
  version: '0.1.0',
  minCoreVersion: '1.4.0',
  route: '/statistiques',
  row: 'complementary',
  order: 70,
  permissions: {
    // Consultation et téléchargement ouverts aux visiteurs (décision du 01/12/2026).
    'statistics.read': ['visitor', 'agent', 'contributor', 'editor', 'admin'],
    // Désigner les responsables et publier. Les agents désignés publient sans ce droit (liste du module).
    'statistics.manage': ['admin'],
  },
  notificationTypes: [
    { type: 'statistics.quarantined', label: 'Fichier statistique mis en quarantaine' },
  ],
  auditActions: [
    'statistics.created',
    'statistics.updated',
    'statistics.published',
    'statistics.unpublished',
    'statistics.deleted',
    'statistics.file_added',
    'statistics.file_downloaded',
    'statistics.manager_added',
    'statistics.manager_removed',
  ],
});
