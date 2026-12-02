import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'applications',
  name: 'Applications DSSI',
  description:
    'Vitrine des applications développées par la DSSI, avec description et lien d’accès.',
  version: '0.2.0',
  minCoreVersion: '1.3.0',
  route: '/applications',
  row: 'main',
  order: 50,
  permissions: {
    // Fiches et accès aux applications sont ouverts à tous, sans connexion (décision du 10/11/2026) : seul le Partage
    // de données demande une connexion, selon la direction. Le visiteur ne reçoit qu'un droit de lecture.
    'applications.read': ['visitor', 'agent', 'contributor', 'editor', 'admin'],
    // « Proposer une idée » (EF-55).
    'applications.suggest': ['agent', 'contributor', 'editor', 'admin'],
    'applications.manage': ['admin'],
  },
  notificationTypes: [
    { type: 'applications.idea', label: 'Nouvelle idée d’application' },
    { type: 'applications.idea-answered', label: 'Réponse à mon idée d’application' },
  ],
  auditActions: [
    'applications.created',
    'applications.updated',
    'applications.domain_created',
    'applications.domain_updated',
    'applications.domain_deleted',
    'applications.idea_created',
    'applications.idea_answered',
  ],
});
